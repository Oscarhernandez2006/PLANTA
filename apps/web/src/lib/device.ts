const AGENT_URL =
  (import.meta.env.VITE_AGENT_URL as string | undefined) ??
  'http://127.0.0.1:47615';

export interface LocalDeviceInfo {
  hostname: string;
  platform: string;
  macs: string[];
  primaryMac: string | null;
}

export interface ScaleReadResult {
  ok: boolean;
  value: number | null;
  port: string | null;
  baudRate: number | null;
  error: string | null;
  /** Última trama recibida (diagnóstico cuando no se pudo tomar el peso). */
  trama?: string | null;
}

export interface ScalePortInfo {
  path: string;
  manufacturer: string | null;
  friendlyName: string | null;
  serialNumber: string | null;
}

/** Resultado de detectar la báscula en un puerto. */
export interface ScaleDetectPort extends ScalePortInfo {
  /** El puerto se pudo abrir (existe y no está ocupado). */
  abre: boolean;
  /** Llegaron datos por el puerto (hay un equipo conectado enviando). */
  datos: boolean;
  /** Última línea recibida (trama) o null. */
  trama: string | null;
  /** Peso leído de la trama o null si no se pudo interpretar. */
  valor: number | null;
  baudRate: number | null;
  error: string | null;
}

export interface ScaleDetectResult {
  bascula: { port: string; baudRate: number; value: number; trama: string | null } | null;
  puertos: ScaleDetectPort[];
}

export interface PrinterInfo {
  name: string;
  isDefault: boolean;
}

export interface PrintRawResult {
  ok: boolean;
  output?: string;
  error?: string;
}

/** Estado del actualizador automático de la app de escritorio. */
export interface UpdateState {
  status: 'idle' | 'checking' | 'up-to-date' | 'downloading' | 'downloaded' | 'error';
  /** Versión nueva disponible/descargada. */
  version: string | null;
  percent: number;
  error: string | null;
  /** Versión instalada (solo en getUpdateState). */
  appVersion?: string;
}

/** Puente expuesto por la app de escritorio (Electron) vía preload. */
interface FrigoDesktopBridge {
  getDeviceInfo: () => Promise<LocalDeviceInfo>;
  getStationConfig?: () => Promise<ConfigEstacion>;
  setStationConfig?: (cambios: Partial<Record<keyof ConfigEstacion, string | number | null>>) => Promise<ConfigEstacion>;
  openKeyboard?: () => Promise<{ ok: boolean }>;
  refocusWindow?: () => void;
  readScale?: (options?: {
    port?: string;
    timeoutMs?: number;
    baudRate?: number;
  }) => Promise<ScaleReadResult>;
  listScalePorts?: () => Promise<ScalePortInfo[]>;
  detectScale?: (options?: { msPorVelocidad?: number }) => Promise<ScaleDetectResult>;
  listPrinters?: () => Promise<PrinterInfo[]>;
  printRaw?: (printerName: string, content: string) => Promise<PrintRawResult>;
  getUpdateState?: () => Promise<UpdateState>;
  installUpdate?: () => Promise<{ ok: boolean }>;
  onUpdateStatus?: (callback: (state: UpdateState) => void) => () => void;
}
declare global {
  interface Window {
    frigoDesktop?: FrigoDesktopBridge;
  }
}

/** Indica si corremos dentro de la app de escritorio. */
export function isDesktop(): boolean {
  return typeof window !== 'undefined' && !!window.frigoDesktop;
}

/**
 * En Electron, después de un alert/confirm/prompt nativo los campos quedan sin
 * recibir el teclado hasta hacer clic fuera de la ventana. Envuelve esas
 * funciones para devolverle el foco a la ventana al cerrarse el diálogo.
 */
export function instalarArregloFocoDialogos() {
  const refocus = window.frigoDesktop?.refocusWindow;
  if (!refocus) return;
  const confirmNativo = window.confirm.bind(window);
  const alertNativo = window.alert.bind(window);
  const promptNativo = window.prompt.bind(window);
  window.confirm = (message?: string) => {
    try {
      return confirmNativo(message);
    } finally {
      refocus();
    }
  };
  window.alert = (message?: unknown) => {
    try {
      alertNativo(message);
    } finally {
      refocus();
    }
  };
  window.prompt = (message?: string, _default?: string) => {
    try {
      return promptNativo(message, _default);
    } finally {
      refocus();
    }
  };
}

/** Abre el teclado en pantalla de Windows (solo en la app de escritorio). */
export async function openOnScreenKeyboard(): Promise<boolean> {
  if (window.frigoDesktop?.openKeyboard) {
    try {
      const r = await window.frigoDesktop.openKeyboard();
      return !!r?.ok;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Obtiene la info del equipo (MAC incluida).
 * - En la app de escritorio: MAC nativa vía puente, sin agente ni HTTP.
 * - En navegador: consulta el agente local por HTTP (fallback).
 */
export async function getLocalDeviceInfo(
  timeoutMs = 2500,
): Promise<LocalDeviceInfo> {
  if (window.frigoDesktop) {
    return window.frigoDesktop.getDeviceInfo();
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${AGENT_URL}/device-info`, { signal: ctrl.signal });
    if (!res.ok) throw new Error('agent_error');
    return (await res.json()) as LocalDeviceInfo;
  } finally {
    clearTimeout(timer);
  }
}

export async function readScale(options?: {
  port?: string;
  timeoutMs?: number;
  baudRate?: number;
  /** Ignora lecturas inestables (US) y espera hasta que el peso quede quieto; nunca devuelve un peso en movimiento. */
  esperarEstable?: boolean;
}): Promise<ScaleReadResult> {
  if (window.frigoDesktop?.readScale) {
    return window.frigoDesktop.readScale(options);
  }

  return {
    ok: false,
    value: null,
    port: null,
    baudRate: null,
    error: 'not_supported',
  };
}

/** Lista los puertos serie disponibles (solo en la app de escritorio). */
export async function listScalePorts(): Promise<ScalePortInfo[]> {
  if (window.frigoDesktop?.listScalePorts) {
    try {
      return await window.frigoDesktop.listScalePorts();
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Revisa todos los puertos COM a la vez y devuelve en cuál responde la
 * báscula (con su trama). Null si la app de escritorio no lo soporta.
 */
export async function detectScale(): Promise<ScaleDetectResult | null> {
  if (!window.frigoDesktop?.detectScale) return null;
  try {
    return await window.frigoDesktop.detectScale({ msPorVelocidad: 1500 });
  } catch {
    return null;
  }
}

const SCALE_PORT_KEY = 'frigo.scale.port';
const SCALE_BAUD_KEY = 'frigo.scale.baud';
const PRINTER_NAME_KEY = 'frigo.printer.name';

/** Parámetros fijos de la estación, guardados en un archivo del equipo por la app de escritorio. */
export interface ConfigEstacion {
  printerName?: string;
  scalePort?: string;
  scaleBaud?: number;
}

const CLAVES: [keyof ConfigEstacion, string][] = [
  ['printerName', PRINTER_NAME_KEY],
  ['scalePort', SCALE_PORT_KEY],
  ['scaleBaud', SCALE_BAUD_KEY],
];

function guardarEnEquipo(cambios: Partial<Record<keyof ConfigEstacion, string | number | null>>) {
  void window.frigoDesktop?.setStationConfig?.(cambios).catch(() => undefined);
}

/**
 * Al arrancar: lo guardado en el equipo manda sobre localStorage (que se pierde si cambia
 * el origen de la página). Si el archivo aún no tiene un valor, se sube el de localStorage.
 */
export async function sincronizarConfigEstacion() {
  const bridge = window.frigoDesktop;
  if (!bridge?.getStationConfig) return;
  try {
    const config = await bridge.getStationConfig();
    const faltan: Partial<Record<keyof ConfigEstacion, string>> = {};
    for (const [campo, clave] of CLAVES) {
      const valor = config[campo];
      if (valor != null && valor !== '') window.localStorage.setItem(clave, String(valor));
      else {
        const local = window.localStorage.getItem(clave);
        if (local) faltan[campo] = local;
      }
    }
    if (Object.keys(faltan).length) {
      if (faltan.scaleBaud) guardarEnEquipo({ ...faltan, scaleBaud: Number(faltan.scaleBaud) });
      else guardarEnEquipo(faltan);
    }
  } catch {
    /* sin acceso al archivo: queda localStorage */
  }
}

/** Puerto de báscula guardado por el usuario (persistente). */
export function getSavedScalePort(): string | null {
  try {
    return window.localStorage.getItem(SCALE_PORT_KEY);
  } catch {
    return null;
  }
}

export function setSavedScalePort(port: string | null): void {
  guardarEnEquipo({ scalePort: port });
  try {
    if (port) window.localStorage.setItem(SCALE_PORT_KEY, port);
    else window.localStorage.removeItem(SCALE_PORT_KEY);
  } catch {
    /* almacenamiento no disponible */
  }
}

export function getSavedScaleBaud(): number | null {
  try {
    const raw = window.localStorage.getItem(SCALE_BAUD_KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

export function setSavedScaleBaud(baud: number | null): void {
  guardarEnEquipo({ scaleBaud: baud });
  try {
    if (baud) window.localStorage.setItem(SCALE_BAUD_KEY, String(baud));
    else window.localStorage.removeItem(SCALE_BAUD_KEY);
  } catch {
    /* almacenamiento no disponible */
  }
}

/** Lista las impresoras instaladas en Windows (solo en la app de escritorio). */
export async function listPrinters(): Promise<PrinterInfo[]> {
  if (window.frigoDesktop?.listPrinters) {
    try {
      return await window.frigoDesktop.listPrinters();
    } catch {
      return [];
    }
  }
  return [];
}

/** Envía contenido crudo (ej. ZPL) directo a una impresora de Windows, sin pasar por el driver. */
export async function printRaw(
  printerName: string,
  content: string,
): Promise<PrintRawResult> {
  if (window.frigoDesktop?.printRaw) {
    return window.frigoDesktop.printRaw(printerName, content);
  }
  return { ok: false, error: 'not_supported' };
}

/** Impresora de presintos guardada por el usuario (persistente). */
export function getSavedPrinterName(): string | null {
  try {
    return window.localStorage.getItem(PRINTER_NAME_KEY);
  } catch {
    return null;
  }
}

export function setSavedPrinterName(name: string | null): void {
  guardarEnEquipo({ printerName: name });
  try {
    if (name) window.localStorage.setItem(PRINTER_NAME_KEY, name);
    else window.localStorage.removeItem(PRINTER_NAME_KEY);
  } catch {
    /* almacenamiento no disponible */
  }
}
