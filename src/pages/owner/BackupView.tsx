import React, { useState } from 'react';
import { Property } from '../../types';
import { api } from '../../services/api';
import { decryptBackup, encryptBackup, MAX_BACKUP_BYTES, MAX_ENCRYPTED_BACKUP_BYTES } from '../../services/backupEncryption';
import { useToast } from '../../components/Toast';
import { ButtonSpinner } from '../../components/LoadingStates';
import { Download, ShieldCheck, Database, HardDriveDownload } from 'lucide-react';

interface BackupViewProps {
  property: Property;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export const BackupView: React.FC<BackupViewProps> = ({ property }) => {
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [recoveryPassphrase, setRecoveryPassphrase] = useState('');
  const [decrypting, setDecrypting] = useState(false);

  const handleExport = async () => {
    if (passphrase !== confirmation) {
      showToast('Backup passphrases do not match.', 'error');
      return;
    }
    if (passphrase.length < 12 || passphrase.length > 1024) {
      showToast('Use a backup passphrase between 12 and 1024 characters.', 'error');
      return;
    }
    setExporting(true);
    try {
      const backup = await api.getBackupExport(property.id);
      if (backup.size > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the 16 MiB export limit.');
      const archive = await encryptBackup(await backup.arrayBuffer(), passphrase);
      download(new Blob([archive], { type: 'application/json' }), `staydesk-backup-${property.id}-${Date.now()}.staydesk`);
      showToast('Encrypted backup prepared for download.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to encrypt backup.', 'error');
    } finally {
      setPassphrase('');
      setConfirmation('');
      setExporting(false);
    }
  };

  const handleDecrypt = async () => {
    if (!backupFile) {
      showToast('Select an encrypted backup first.', 'error');
      return;
    }
    setDecrypting(true);
    try {
      if (backupFile.size > MAX_ENCRYPTED_BACKUP_BYTES) throw new Error('Encrypted backup exceeds the size limit.');
      const contents = await decryptBackup(await backupFile.text(), recoveryPassphrase);
      download(new Blob([contents], { type: 'application/json' }), `staydesk-decrypted-${Date.now()}.json`);
      showToast('Decrypted JSON prepared for download. Store it securely.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to decrypt backup.', 'error');
    } finally {
      setRecoveryPassphrase('');
      setDecrypting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-black text-slate-900 tracking-tight">Data Backup & Export</h1>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Encrypt a property export with a passphrase you control.
        </p>
      </div>

      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-600 shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Export Property Dataset</h2>
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
              Encrypts an export of rooms, beds, resident profiles, rent transactions and expense ledgers for <strong>{property.name}</strong>.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
          <div className="flex items-center gap-2 font-bold text-slate-800">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Keep your passphrase safe</span>
          </div>
          <p className="text-[11px] leading-relaxed">
            Use a strong, unique passphrase of at least 12 characters. It is not stored by the app; if lost, this backup cannot be decrypted. The export is limited to 16 MiB. This does not encrypt the database or replace automated backups.
          </p>
        </div>

        <div className="space-y-3">
          <label className="block text-xs font-bold text-slate-700" htmlFor="backup-passphrase">
            Backup passphrase
            <input id="backup-passphrase" type="password" autoComplete="new-password" maxLength={1024} value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)} disabled={exporting}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="block text-xs font-bold text-slate-700" htmlFor="backup-confirmation">
            Confirm passphrase
            <input id="backup-confirmation" type="password" autoComplete="new-password" maxLength={1024} value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)} disabled={exporting}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </label>
        </div>

        <div className="pt-1">
          <button
            onClick={handleExport}
            disabled={exporting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-md transition active:scale-95 disabled:opacity-60"
          >
            {exporting ? (
              <ButtonSpinner label="Generating Backup Archive..." />
            ) : (
              <>
                <HardDriveDownload className="w-4 h-4" />
                <span>Download encrypted backup</span>
              </>
            )}
          </button>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
          <h2 className="text-base font-extrabold text-slate-900">Recover an export</h2>
          <p className="text-xs text-slate-600">
            Decrypting downloads a readable JSON file; it does not restore data into the app. Protect and delete the plaintext file when no longer needed.
          </p>
          <label className="block text-xs font-bold text-slate-700" htmlFor="backup-file">
            Encrypted backup file
            <input id="backup-file" type="file" accept=".staydesk,application/json" disabled={decrypting}
              onChange={(event) => setBackupFile(event.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm" />
          </label>
          <label className="block text-xs font-bold text-slate-700" htmlFor="recovery-passphrase">
            Backup passphrase
            <input id="recovery-passphrase" type="password" autoComplete="off" maxLength={1024} value={recoveryPassphrase}
              onChange={(event) => setRecoveryPassphrase(event.target.value)} disabled={decrypting}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <button onClick={handleDecrypt} disabled={decrypting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-300 text-slate-800 font-bold text-xs disabled:opacity-60">
            {decrypting ? <ButtonSpinner label="Decrypting..." /> : <><Download className="w-4 h-4" /> Decrypt and download JSON</>}
          </button>
        </div>
      </div>
    </div>
  );
};
