// ============================================================================
// Proceso principal de Electron.
// Envuelve el frontend (mismo React/Vite) y expone la MAC nativa del equipo
// por IPC, reemplazando al agente local. No requiere servicio aparte.
// ============================================================================

const { app, BrowserWindow, ipcMain } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { SerialPort } = require('serialport');

function extractWeightValue(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/kg|KG|kG|g|G|lb|LB|lbs|LBS/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const match = cleaned.match(/-?\d+(?:[.,]\d+)?/);
  if (!match) return null;

  const value = Number(match[0].replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

// Trama de la báscula: "ST,GS,+   1.90kg" (ST = estable) o "US,..." (inestable).
// Otras básculas (p. ej. camionera) envían solo el peso, sin ST/US: `marcada` = false.
function parseScaleLine(line) {
  if (!line || typeof line !== 'string') return null;
  const s = line.replace(/[\x00-\x1F\x7F]/g, ' ').trim();
  if (!s) return null;

  const stable = /^ST\b/i.test(s);
  const unstable = /^US\b/i.test(s);
  const value = extractWeightValue(s);
  if (value === null) return null;

  return { stable: stable && !unstable, value, marcada: stable || unstable };
}

// Separa tramas por fin de línea o por STX/ETX (básculas que no envían salto de línea).
const SEPARADOR_TRAMA = /[\r\n\x02\x03]+/;
// Tramas sin ST/US: se toma el peso cuando llega igual estas veces seguidas.
const REPETICIONES_ESTABLE = 3;
// Con `esperarEstable`: una vez la báscula responde, cuánto se espera a que el
// peso se estabilice (ST, o repetido) antes de rendirse con `no_stable`.
const ESPERA_ESTABLE_MS = 15000;

async function listSerialPorts() {
  try {
    const ports = await SerialPort.list();
    return ports.map((port) => port.path);
  } catch {
    return [];
  }
}

async function listSerialPortsDetailed() {
  try {
    const ports = await SerialPort.list();
    return ports.map((port) => ({
      path: port.path,
      manufacturer: port.manufacturer ?? null,
      friendlyName: port.friendlyName ?? null,
      serialNumber: port.serialNumber ?? null,
    }));
  } catch {
    return [];
  }
}

/**
 * Lee un peso de la báscula por puerto serie.
 * - Sin `esperarEstable` (comportamiento histórico): espera `timeoutMs` un peso
 *   estable; en básculas sin ST/US, al vencer toma la última lectura recibida.
 * - Con `esperarEstable` (embalaje desposte/acondicionamiento): mientras la
 *   báscula marque US (inestable) se ignora la lectura y se sigue esperando
 *   hasta ESPERA_ESTABLE_MS desde la primera trama; nunca se devuelve un peso
 *   inestable, si no se estabiliza responde `no_stable`.
 */
async function readScaleSerial({ port, timeoutMs = 4000, baudRate, esperarEstable = false } = {}) {
  const candidatePorts = port ? [port] : await listSerialPorts();
  const baudRates = baudRate
    ? [baudRate]
    : [9600, 19200, 2400, 38400, 57600, 115200];
  let ultimaTramaRecibida = null;

  for (const candidate of candidatePorts) {
    for (const baudRate of baudRates) {
      try {
        const serial = new SerialPort({
          path: candidate,
          baudRate,
          autoOpen: false,
          dataBits: 8,
          parity: 'none',
          stopBits: 1,
        });

        const result = await new Promise((resolve) => {
          let terminado = false;
          let ultimoSinMarca = null;
          let repeticiones = 0;
          let ultimaTrama = null;
          let esperandoEstable = false;

          const terminar = (r) => {
            if (terminado) return;
            terminado = true;
            clearTimeout(timeout);
            serial.removeAllListeners('data');
            serial.close(() => resolve(r));
          };
          const tomar = (v) =>
            terminar({ ok: true, value: Number(v.toFixed(2)), port: candidate, baudRate, trama: ultimaTrama });

          // Al vencer el tiempo: si la báscula envía solo el peso (sin ST/US), usa el último leído,
          // salvo que se exija peso estable: ahí una lectura que sigue cambiando no sirve.
          const alVencer = () => {
            if (ultimoSinMarca !== null && !esperarEstable) tomar(ultimoSinMarca);
            // `respondio`: la báscula sí habló en este puerto/velocidad; no tiene sentido probar otros.
            else terminar({ ok: false, value: null, error: 'no_stable', trama: ultimaTrama, respondio: ultimaTrama !== null });
          };
          let timeout = setTimeout(alVencer, timeoutMs);

          // Ya sabemos que este puerto/velocidad es la báscula: se le da más
          // tiempo para que el peso quede quieto (el timeout corto es solo para detectar).
          const extenderEsperaEstable = () => {
            if (!esperarEstable || esperandoEstable) return;
            esperandoEstable = true;
            clearTimeout(timeout);
            timeout = setTimeout(alVencer, ESPERA_ESTABLE_MS);
          };

          serial.on('error', (error) => terminar({ ok: false, value: null, error: String(error) }));

          serial.on('open', () => {
            let buffer = '';
            serial.on('data', (chunk) => {
              buffer += chunk.toString('latin1');
              const tramas = buffer.split(SEPARADOR_TRAMA);
              // Conserva la última trama si aún está incompleta.
              buffer = tramas.pop() ?? '';
              if (buffer.length > 200) buffer = buffer.slice(-200);

              for (const trama of tramas) {
                const parsed = parseScaleLine(trama);
                if (!parsed) continue;
                ultimaTrama = trama.replace(/[\x00-\x1F\x7F]/g, ' ').trim().slice(0, 80);
                extenderEsperaEstable();

                if (parsed.marcada) {
                  // Primer peso estable (ST): se toma y se cierra.
                  if (parsed.stable) return tomar(parsed.value);
                  continue;
                }

                repeticiones = parsed.value === ultimoSinMarca ? repeticiones + 1 : 1;
                ultimoSinMarca = parsed.value;
                if (repeticiones >= REPETICIONES_ESTABLE) return tomar(parsed.value);
              }
            });
          });

          serial.open((err) => {
            if (err && !terminado) {
              terminado = true;
              clearTimeout(timeout);
              resolve({ ok: false, value: null, error: String(err) });
            }
          });
        });

        if (result && result.ok) {
          return result;
        }
        // La báscula respondió pero el peso no se estabilizó: se informa tal cual,
        // sin seguir probando puertos/velocidades (eso tardaría y ocultaría la causa).
        if (result?.error === 'no_stable' && result.respondio) {
          return { ok: false, value: null, port: candidate, baudRate, error: 'no_stable', trama: result.trama };
        }
        if (result?.trama) ultimaTramaRecibida = result.trama;
      } catch {
        // Intenta con el siguiente puerto / baudrate.
      }
    }
  }

  return { ok: false, value: null, error: 'scale_not_found', trama: ultimaTramaRecibida };
}

/**
 * Prueba un puerto en una velocidad durante `ms`: devuelve si abrió, si
 * llegaron datos y la primera línea con peso (trama) que se recibió.
 */
function sondearPuerto(path, baudRate, ms) {
  return new Promise((resolve) => {
    let serial;
    try {
      serial = new SerialPort({ path, baudRate, autoOpen: false, dataBits: 8, parity: 'none', stopBits: 1 });
    } catch (e) {
      resolve({ abre: false, error: String(e) });
      return;
    }
    let buffer = '';
    let datos = false;
    let ultimaTrama = null;
    let terminado = false;
    const fin = (r) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(timer);
      serial.removeAllListeners('data');
      serial.close(() => resolve(r));
    };
    const timer = setTimeout(() => fin({ abre: true, datos, trama: ultimaTrama, valor: null }), ms);
    serial.on('error', (e) => fin({ abre: false, error: String(e) }));
    serial.on('data', (chunk) => {
      datos = true;
      buffer += chunk.toString('latin1');
      const lineas = buffer.split(SEPARADOR_TRAMA);
      buffer = lineas.pop() ?? '';
      if (buffer.length > 200) buffer = buffer.slice(-200);
      for (const linea of lineas) {
        const limpia = linea.replace(/[\x00-\x1F\x7F]/g, ' ').trim();
        if (!limpia) continue;
        ultimaTrama = limpia.slice(0, 80);
        const parsed = parseScaleLine(limpia);
        if (parsed) {
          fin({ abre: true, datos: true, trama: ultimaTrama, valor: parsed.value, estable: parsed.stable });
          return;
        }
      }
    });
    serial.open((err) => {
      if (err) {
        terminado = true;
        clearTimeout(timer);
        resolve({ abre: false, error: String(err) });
      }
    });
  });
}

/**
 * Detecta en qué puerto COM está la báscula: revisa todos los puertos a la
 * vez (cada uno prueba las velocidades una tras otra) y devuelve, por puerto,
 * si abrió, si recibió datos, la trama y el peso leído.
 */
async function detectScale({ msPorVelocidad = 1500 } = {}) {
  const puertos = await listSerialPortsDetailed();
  const velocidades = [9600, 19200, 2400, 38400, 57600, 115200];
  const resultados = await Promise.all(
    puertos.map(async (p) => {
      let mejor = { abre: false, datos: false, trama: null, valor: null, baudRate: null, error: null };
      for (const baudRate of velocidades) {
        const r = await sondearPuerto(p.path, baudRate, msPorVelocidad);
        if (!r.abre) {
          // No se puede abrir (ocupado o sin dispositivo): no tiene caso probar otras velocidades.
          mejor = { ...mejor, error: r.error ?? 'no_abre' };
          break;
        }
        mejor = { ...mejor, abre: true, error: null };
        if (r.datos && !mejor.datos) mejor = { ...mejor, datos: true, trama: r.trama, baudRate };
        if (r.valor != null) {
          mejor = { ...mejor, datos: true, trama: r.trama, valor: r.valor, estable: !!r.estable, baudRate };
          break;
        }
      }
      return { ...p, ...mejor };
    }),
  );
  const bascula = resultados.find((r) => r.valor != null) ?? null;
  return {
    bascula: bascula ? { port: bascula.path, baudRate: bascula.baudRate, value: bascula.valor, trama: bascula.trama } : null,
    puertos: resultados,
  };
}

// En dev carga el servidor de Vite; en producción, los archivos empaquetados.
const DEV_URL = process.env.FRIGO_DEV_URL || 'http://localhost:5173';

const userDataPath = path.join(app.getPath('appData'), 'Frigorifico Planta');
const cachePath = path.join(userDataPath, 'Cache');

try {
  fs.mkdirSync(userDataPath, { recursive: true });
  fs.mkdirSync(cachePath, { recursive: true });
  app.setPath('userData', userDataPath);
  app.setPath('cache', cachePath);
} catch (error) {
  console.warn('No se pudo preparar la ruta de datos/caché de Electron:', error);
}

/** MAC físicas (no internas, no nulas), sin duplicados. */
function collectMacs() {
  const ifaces = os.networkInterfaces();
  const macs = new Set();
  for (const name of Object.keys(ifaces).sort()) {
    for (const info of ifaces[name] ?? []) {
      if (info.internal) continue;
      if (!info.mac || info.mac === '00:00:00:00:00:00') continue;
      macs.add(info.mac.toUpperCase());
    }
  }
  return [...macs];
}

function deviceInfo() {
  const macs = collectMacs();
  return {
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    macs,
    primaryMac: macs[0] ?? null,
  };
}

ipcMain.handle('device:get-info', () => deviceInfo());

// Parámetros de la estación (impresora, báscula): archivo en userData, sobrevive a
// actualizaciones y no depende del origen de la página como localStorage.
const configEstacionPath = () => path.join(app.getPath('userData'), 'estacion.json');
function leerConfigEstacion() {
  try {
    return JSON.parse(fs.readFileSync(configEstacionPath(), 'utf8')) || {};
  } catch {
    return {};
  }
}
ipcMain.handle('config:get', () => leerConfigEstacion());
ipcMain.handle('config:set', (_, cambios = {}) => {
  const config = { ...leerConfigEstacion(), ...cambios };
  for (const k of Object.keys(config)) if (config[k] == null || config[k] === '') delete config[k];
  fs.mkdirSync(path.dirname(configEstacionPath()), { recursive: true });
  fs.writeFileSync(configEstacionPath(), JSON.stringify(config, null, 2));
  return config;
});

// Bug conocido de Electron (electron#31917): tras un alert()/confirm() nativo
// los campos dejan de recibir el teclado hasta que la ventana pierde y
// recupera el foco. El frontend pide esto después de cada diálogo.
ipcMain.on('window:refocus', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  win.blur();
  win.focus();
  event.sender.focus();
});

// Scripts .ps1 que ejecuta PowerShell: en la app instalada van en
// app.asar.unpacked (asarUnpack), porque PowerShell no puede leer dentro de app.asar.
function rutaScript(nombre) {
  return path
    .join(__dirname, nombre)
    .replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

// Abre el TECLADO TÁCTIL de Windows (TabTip) vía script PowerShell (COM Toggle).
ipcMain.handle('keyboard:open', () => {
  if (process.platform !== 'win32') return { ok: false, reason: 'not_windows' };
  return new Promise((resolve) => {
    try {
      const script = rutaScript('open-touch-keyboard.ps1');
      const child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-WindowStyle',
          'Hidden',
          '-File',
          script,
        ],
        { detached: true, stdio: 'ignore', windowsHide: true },
      );
      child.on('error', (err) => resolve({ ok: false, error: String(err) }));
      child.unref();
      resolve({ ok: true });
    } catch (e) {
      resolve({ ok: false, error: String(e) });
    }
  });
});

ipcMain.handle('scale:read-stable', async (_, options = {}) => {
  const result = await readScaleSerial(options);
  return {
    ok: !!result.ok,
    value: result.value ?? null,
    port: result.port ?? null,
    baudRate: result.baudRate ?? null,
    error: result.error ?? null,
    trama: result.trama ?? null,
  };
});

ipcMain.handle('scale:list-ports', () => listSerialPortsDetailed());

ipcMain.handle('scale:detect', (_, options = {}) => detectScale(options));

/** Lista las impresoras instaladas en Windows (nombre exacto para imprimir RAW). */
ipcMain.handle('printer:list', async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (!win) return [];
  try {
    const printers = await win.webContents.getPrintersAsync();
    return printers.map((p) => ({ name: p.name, isDefault: !!p.isDefault }));
  } catch {
    return [];
  }
});

/**
 * Envía ZPL (u otro texto crudo) directo al spooler de Windows en modo RAW,
 * sin pasar por el driver (necesario para que la Zebra lo interprete como
 * ZPL y no como texto/gráfico). Escribe el contenido a un archivo temporal
 * y lo manda vía `print-raw.ps1` (WinSpool RAW), evitando compartir la
 * impresora o depender del puerto exacto (USB001, etc.).
 */
/**
 * Impresión RAW en Windows con un PowerShell que queda abierto (print-raw-worker.ps1): compila
 * la ayuda de WinSpool una sola vez, así cada etiqueta sale casi al instante. Si el proceso no
 * arranca o falla, se usa el método de siempre (un PowerShell por impresión).
 */
const impresionRaw = {
  hijo: null,
  listo: null,
  pendientes: new Map(),
  siguienteId: 1,
};

function cerrarWorkerImpresion(motivo) {
  const { hijo, pendientes } = impresionRaw;
  impresionRaw.hijo = null;
  impresionRaw.listo = null;
  for (const { resolve, timer } of pendientes.values()) {
    clearTimeout(timer);
    resolve({ ok: false, error: motivo, reintentar: true });
  }
  pendientes.clear();
  if (hijo && !hijo.killed) hijo.kill();
}

function iniciarWorkerImpresion() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  if (impresionRaw.listo) return impresionRaw.listo;

  impresionRaw.listo = new Promise((resolveListo) => {
    let hijo;
    try {
      hijo = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', rutaScript('print-raw-worker.ps1')],
        { windowsHide: true },
      );
    } catch {
      impresionRaw.listo = null;
      resolveListo(false);
      return;
    }
    impresionRaw.hijo = hijo;
    let buffer = '';
    let listo = false;
    const arranque = setTimeout(() => {
      if (!listo) {
        cerrarWorkerImpresion('worker_sin_respuesta');
        resolveListo(false);
      }
    }, 30000);

    hijo.stdout.on('data', (d) => {
      buffer += d.toString();
      const lineas = buffer.split(/\r?\n/);
      buffer = lineas.pop() ?? '';
      for (const linea of lineas) {
        if (!listo && linea.trim() === 'READY') {
          listo = true;
          clearTimeout(arranque);
          resolveListo(true);
          continue;
        }
        const [id, estado, ...resto] = linea.split('\t');
        const trabajo = impresionRaw.pendientes.get(id);
        if (!trabajo) continue;
        impresionRaw.pendientes.delete(id);
        clearTimeout(trabajo.timer);
        trabajo.resolve(
          estado === 'OK'
            ? { ok: true, output: `OK: ${resto.join(' ')} bytes enviados.` }
            : { ok: false, error: resto.join(' ') || 'error_impresion' },
        );
      }
    });
    hijo.stderr.on('data', () => {});
    const terminar = () => {
      clearTimeout(arranque);
      if (impresionRaw.hijo === hijo) cerrarWorkerImpresion('worker_cerrado');
      if (!listo) resolveListo(false);
    };
    hijo.on('exit', terminar);
    hijo.on('error', terminar);
  });
  return impresionRaw.listo;
}

async function imprimirConWorker(printerName, content) {
  if (!(await iniciarWorkerImpresion()) || !impresionRaw.hijo) {
    return { ok: false, error: 'worker_no_disponible', reintentar: true };
  }
  const id = String(impresionRaw.siguienteId++);
  const linea = [
    id,
    Buffer.from(printerName, 'utf8').toString('base64'),
    Buffer.from(content, 'utf8').toString('base64'),
  ].join('\t');
  return new Promise((resolve) => {
    // Si el spooler no responde, se descarta el proceso y se reintenta con el método de siempre.
    const timer = setTimeout(() => {
      impresionRaw.pendientes.delete(id);
      cerrarWorkerImpresion('worker_sin_respuesta');
      resolve({ ok: false, error: 'worker_sin_respuesta', reintentar: true });
    }, 15000);
    impresionRaw.pendientes.set(id, { resolve, timer });
    impresionRaw.hijo.stdin.write(`${linea}\n`);
  });
}

ipcMain.handle('printer:print-raw', async (_, { printerName, content } = {}) => {
  if (!printerName || !content) {
    return { ok: false, error: 'faltan_datos' };
  }
  if (process.platform === 'win32') {
    const rapido = await imprimirConWorker(printerName, content);
    // Un error de la impresora (nombre, spooler) se informa; solo se reintenta si falló el proceso.
    if (rapido.ok || !rapido.reintentar) return rapido;
  }
  return imprimirUnaVez(printerName, content);
});

app.on('before-quit', () => cerrarWorkerImpresion('app_cerrada'));

/** Método de siempre: un proceso por impresión (Windows: print-raw.ps1; Linux/macOS: CUPS). */
function imprimirUnaVez(printerName, content) {
  const tempFile = path.join(
    os.tmpdir(),
    `presinto-${Date.now()}-${Math.random().toString(36).slice(2)}.zpl`,
  );
  try {
    fs.writeFileSync(tempFile, content, 'utf8');
  } catch (e) {
    return { ok: false, error: `no_se_pudo_escribir_temp: ${String(e)}` };
  }

  return new Promise((resolve) => {
    // Windows: WinSpool RAW vía print-raw.ps1. Linux/macOS: CUPS con `lp -o raw`
    // (el ZPL llega tal cual a la Zebra, sin pasar por el filtro del driver).
    const child =
      process.platform === 'win32'
        ? spawn(
            'powershell.exe',
            [
              '-NoProfile',
              '-ExecutionPolicy',
              'Bypass',
              '-File',
              rutaScript('print-raw.ps1'),
              '-PrinterName',
              printerName,
              '-FilePath',
              tempFile,
            ],
            { windowsHide: true },
          )
        : spawn('lp', ['-d', printerName, '-o', 'raw', tempFile]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => {
      fs.unlink(tempFile, () => {});
      if (code === 0) {
        resolve({ ok: true, output: stdout.trim() });
      } else {
        resolve({ ok: false, error: stderr.trim() || `codigo_salida_${code}` });
      }
    });
    child.on('error', (err) => {
      fs.unlink(tempFile, () => {});
      resolve({ ok: false, error: String(err) });
    });
  });
}

let mainWindow = null;

/**
 * Ctrl+P: captura lo que se ve en la ventana, lo arma en un PDF tamaño carta
 * (horizontal o vertical según la forma de la pantalla) y lo abre en el visor
 * de PDF, desde donde se puede guardar o imprimir como en el navegador.
 */
let capturando = false;
async function capturarPantallaEnPdf(win) {
  if (capturando || win.isDestroyed()) return;
  capturando = true;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigpro-captura-'));
  let generador = null;
  try {
    const imagen = await win.webContents.capturePage();
    const { width, height } = imagen.getSize();
    const horizontal = width >= height;
    // Carta (8.5x11 in) con márgenes de 0.3 in: la imagen se escala para caber en una sola hoja.
    const anchoUtil = (horizontal ? 11 : 8.5) - 0.6;
    const altoUtil = (horizontal ? 8.5 : 11) - 0.6;
    const escala = Math.min(anchoUtil / width, altoUtil / height);
    fs.writeFileSync(path.join(dir, 'captura.png'), imagen.toPNG());
    const htmlPath = path.join(dir, 'captura.html');
    fs.writeFileSync(
      htmlPath,
      `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}img{display:block;margin:0 auto;width:${(width * escala).toFixed(3)}in;height:${(height * escala).toFixed(3)}in}</style></head><body><img src="captura.png"></body></html>`,
    );
    generador = new BrowserWindow({ show: false });
    await generador.loadFile(htmlPath);
    const pdf = await generador.webContents.printToPDF({
      landscape: horizontal,
      pageSize: 'Letter',
      printBackground: true,
      margins: { top: 0.3, bottom: 0.3, left: 0.3, right: 0.3 },
    });
    const ahora = new Date();
    const dosDigitos = (n) => String(n).padStart(2, '0');
    const nombre = `SIGPRO ${ahora.getFullYear()}-${dosDigitos(ahora.getMonth() + 1)}-${dosDigitos(ahora.getDate())} ${dosDigitos(ahora.getHours())}${dosDigitos(ahora.getMinutes())}${dosDigitos(ahora.getSeconds())}.pdf`;
    const pdfPath = path.join(dir, nombre);
    fs.writeFileSync(pdfPath, pdf);

    const visor = new BrowserWindow({
      width: 1100,
      height: 800,
      parent: win.isDestroyed() ? undefined : win,
      title: 'Captura de pantalla - SIGPRO',
      icon: path.join(__dirname, 'build', 'icon.png'),
      autoHideMenuBar: true,
      webPreferences: { plugins: true, contextIsolation: true, nodeIntegration: false },
    });
    visor.on('closed', () => fs.rm(dir, { recursive: true, force: true }, () => {}));
    await visor.loadFile(pdfPath);
  } catch (err) {
    console.error('No se pudo generar la captura en PDF:', err);
    fs.rm(dir, { recursive: true, force: true }, () => {});
  } finally {
    if (generador && !generador.isDestroyed()) generador.destroy();
    capturando = false;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: 'SIGPRO',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#0b0f14',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (app.isPackaged) {
    void win.loadFile(path.join(__dirname, 'web', 'index.html'));
  } else {
    void win.loadURL(DEV_URL);
    // DevTools no se abren solas; usar F12 / Ctrl+Shift+I si hacen falta.
  }
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.control || input.meta) && !input.alt && !input.shift && input.key.toLowerCase() === 'p') {
      event.preventDefault();
      void capturarPantallaEnPdf(win);
    }
  });
  mainWindow = win;
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  return win;
}

// ============================================================================
// Actualizaciones automáticas (GitHub Releases, ver "publish" en package.json).
// Al abrir: busca versión nueva; si la hay la descarga e instala antes de
// mostrar la app. Con la app abierta: revisa cada hora, descarga en segundo
// plano y avisa a la interfaz; se instala al pulsar "Reiniciar" o al cerrar.
// ============================================================================

const BUSQUEDA_INICIAL_MS = 15_000; // sin respuesta en este tiempo, se abre la app igual
const DESCARGA_INICIAL_MAX_MS = 5 * 60_000; // descarga más lenta: sigue en segundo plano
const REVISION_PERIODICA_MS = 60 * 60_000;

let updateState = { status: 'idle', version: null, percent: 0, error: null };

function logUpdater(...partes) {
  try {
    fs.appendFileSync(
      path.join(app.getPath('userData'), 'updater.log'),
      `[${new Date().toISOString()}] ${partes.join(' ')}\n`,
    );
  } catch {
    /* sin log no pasa nada */
  }
}

function setUpdateState(patch) {
  updateState = { ...updateState, ...patch };
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('update:status', updateState);
  }
}

ipcMain.handle('update:get-state', () => ({ ...updateState, appVersion: app.getVersion() }));
ipcMain.handle('update:install', () => {
  if (updateState.status !== 'downloaded') return { ok: false };
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return { ok: true };
});

/** Ventana pequeña que muestra el progreso de la actualización al abrir. */
function crearSplash() {
  const splash = new BrowserWindow({
    width: 440,
    height: 230,
    frame: false,
    resizable: false,
    movable: true,
    center: true,
    show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#0b0f14',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;
      font-family:Segoe UI,Arial,sans-serif;background:#0b0f14;color:#e5e7eb;user-select:none}
    h1{font-size:18px;margin:0 0 6px;font-weight:600}
    #txt{font-size:13px;color:#9ca3af;margin-bottom:16px;text-align:center;padding:0 20px}
    .bar{width:320px;height:8px;border-radius:4px;background:#1f2937;overflow:hidden}
    #fill{height:100%;width:0;background:#10b981;transition:width .3s}
    #ver{position:fixed;bottom:10px;font-size:11px;color:#6b7280}
  </style></head><body>
    <h1>SIGPRO</h1><div id="txt">Buscando actualizaciones…</div>
    <div class="bar"><div id="fill"></div></div><div id="ver">Versión ${app.getVersion()}</div>
  </body></html>`;
  void splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  splash.once('ready-to-show', () => splash.show());
  return splash;
}

function actualizarSplash(splash, texto, percent) {
  if (!splash || splash.isDestroyed()) return;
  const js = `document.getElementById('txt').textContent=${JSON.stringify(texto)};` +
    (percent != null ? `document.getElementById('fill').style.width='${Math.round(percent)}%';` : '');
  splash.webContents.executeJavaScript(js).catch(() => {});
}

function configurarUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = { info: (m) => logUpdater('INFO', m), warn: (m) => logUpdater('WARN', m), error: (m) => logUpdater('ERROR', m), debug: () => {} };

  autoUpdater.on('checking-for-update', () => setUpdateState({ status: 'checking', error: null }));
  autoUpdater.on('update-not-available', () => setUpdateState({ status: 'up-to-date' }));
  autoUpdater.on('update-available', (info) =>
    setUpdateState({ status: 'downloading', version: info.version, percent: 0 }),
  );
  autoUpdater.on('download-progress', (p) => setUpdateState({ status: 'downloading', percent: p.percent }));
  autoUpdater.on('update-downloaded', (info) =>
    setUpdateState({ status: 'downloaded', version: info.version, percent: 100 }),
  );
  autoUpdater.on('error', (err) => {
    logUpdater('ERROR', String(err?.stack ?? err));
    setUpdateState({ status: 'error', error: String(err?.message ?? err) });
  });
}

/**
 * Búsqueda al abrir: si hay versión nueva la descarga mostrando el progreso
 * y la instala (la app se reinicia sola). Devuelve true si se está
 * instalando; false para seguir abriendo la app normalmente.
 */
function actualizarAlAbrir(splash) {
  return new Promise((resolve) => {
    let terminado = false;
    const fin = (instalando) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(tBusqueda);
      clearTimeout(tDescarga);
      autoUpdater.off('update-available', alDisponible);
      autoUpdater.off('update-not-available', alNoDisponible);
      autoUpdater.off('download-progress', alProgreso);
      autoUpdater.off('update-downloaded', alDescargada);
      autoUpdater.off('error', alError);
      resolve(instalando);
    };
    let tDescarga = null;
    const tBusqueda = setTimeout(() => fin(false), BUSQUEDA_INICIAL_MS);
    const alDisponible = (info) => {
      clearTimeout(tBusqueda);
      actualizarSplash(splash, `Descargando la versión ${info.version}…`, 0);
      tDescarga = setTimeout(() => fin(false), DESCARGA_INICIAL_MAX_MS);
    };
    const alNoDisponible = () => fin(false);
    const alProgreso = (p) =>
      actualizarSplash(splash, `Descargando actualización… ${Math.round(p.percent)}%`, p.percent);
    const alDescargada = (info) => {
      actualizarSplash(splash, `Instalando la versión ${info.version}…`, 100);
      setTimeout(() => autoUpdater.quitAndInstall(true, true), 800);
      fin(true);
    };
    const alError = () => fin(false);
    autoUpdater.on('update-available', alDisponible);
    autoUpdater.on('update-not-available', alNoDisponible);
    autoUpdater.on('download-progress', alProgreso);
    autoUpdater.on('update-downloaded', alDescargada);
    autoUpdater.on('error', alError);
    autoUpdater.checkForUpdates().catch(() => fin(false));
  });
}

async function arrancar() {
  if (!app.isPackaged) {
    createWindow();
    return;
  }
  configurarUpdater();
  const splash = crearSplash();
  const instalando = await actualizarAlAbrir(splash);
  if (instalando) return;
  createWindow();
  if (!splash.isDestroyed()) splash.close();
  setInterval(() => {
    // Si ya hay una descargada esperando, no se vuelve a buscar.
    if (updateState.status !== 'downloaded' && updateState.status !== 'downloading') {
      autoUpdater.checkForUpdates().catch(() => {});
    }
  }, REVISION_PERIODICA_MS);
}

// Una sola instancia: si se abre otra vez, se enfoca la ventana existente.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    void arrancar();
    // Deja listo el proceso de impresión para que la primera etiqueta no espere a PowerShell.
    setTimeout(() => void iniciarWorkerImpresion(), 3000);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
