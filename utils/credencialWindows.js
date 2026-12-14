/**
 * Lee una credencial genérica del Administrador de credenciales de Windows (sin dependencias:
 * llama a CredRead por PowerShell). Compatible con Python keyring (WinVaultKeyring), que es donde
 * guardan la clave de Odoo los scripts de odoo-integration:
 *   keyring.set_password('odoo-ebc', '<login de Odoo>', '<clave API>')
 * Igual que Python keyring, se busca primero el destino "<servicio>" (si su usuario coincide) y
 * luego "<usuario>@<servicio>".
 *
 * La clave nunca se imprime ni se escribe en archivos: solo viaja por la salida estándar del
 * proceso PowerShell hijo hacia este proceso.
 *
 * Importante: la credencial es de la cuenta de Windows que ejecuta el proceso. Una tarea
 * programada debe correr con esa cuenta y con contraseña guardada (no S4U ni SYSTEM).
 */
const { spawnSync } = require('child_process');

const PS = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CredLector {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredRead(string target, int type, int flags, out IntPtr cred);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr cred);
  public static string[] Leer(string target) {
    IntPtr p;
    if (!CredRead(target, 1, 0, out p)) return null;
    try {
      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
      string v = c.CredentialBlobSize > 0 ? Marshal.PtrToStringUni(c.CredentialBlob, c.CredentialBlobSize / 2) : "";
      return new string[] { c.UserName ?? "", v };
    } finally { CredFree(p); }
  }
}
'@
$t = [Console]::In.ReadLine()
$r = [CredLector]::Leer($t)
if ($r -eq $null) { exit 3 }
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Console]::Out.Write((@{ usuario = $r[0]; secreto = $r[1] } | ConvertTo-Json -Compress))
`;

function leerDestino(target) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS],
    { input: target + '\n', encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (r.error) throw new Error(`No se pudo consultar el Administrador de credenciales: ${r.error.message}`);
  if (r.status === 3) return null;
  if (r.status !== 0) throw new Error(`Error leyendo el Administrador de credenciales (código ${r.status})`);
  return JSON.parse(r.stdout);
}

/** Igual que keyring.get_password(servicio, usuario) de Python. Devuelve null si no existe. */
function obtenerClave(servicio, usuario) {
  if (process.platform !== 'win32') throw new Error('El Administrador de credenciales solo existe en Windows');
  const c = leerDestino(servicio);
  if (c && (!usuario || c.usuario === usuario)) return c.secreto;
  const c2 = leerDestino(`${usuario}@${servicio}`);
  return c2 ? c2.secreto : null;
}

module.exports = { obtenerClave };
