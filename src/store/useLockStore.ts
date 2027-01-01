import {create} from 'zustand';

interface LockState {
  lockEnabled: boolean;
  biometricEnabled: boolean;
  isLocked: boolean;
  pinCode: string; // Phase 1 UI placeholder only; Phase 5 moves to Keystore-backed Argon2id/PBKDF2 hash
  failedAttempts: number;
  setLockEnabled: (enabled: boolean) => void;
  setBiometricEnabled: (enabled: boolean) => void;
  setPinCode: (pin: string) => void;
  lockNow: () => void;
  unlockWithPin: (pin: string) => boolean;
  unlockWithBiometric: () => void;
}

export const useLockStore = create<LockState>((set, get) => ({
  lockEnabled: false,
  biometricEnabled: true,
  isLocked: false,
  pinCode: '1234',
  failedAttempts: 0,
  setLockEnabled: lockEnabled =>
    set({lockEnabled, isLocked: lockEnabled ? false : false}),
  setBiometricEnabled: biometricEnabled => set({biometricEnabled}),
  setPinCode: pinCode => set({pinCode, failedAttempts: 0}),
  lockNow: () => {
    if (get().lockEnabled) {
      set({isLocked: true, failedAttempts: 0});
    }
  },
  unlockWithPin: pin => {
    if (pin === get().pinCode) {
      set({isLocked: false, failedAttempts: 0});
      return true;
    }
    set(s => ({failedAttempts: s.failedAttempts + 1}));
    return false;
  },
  unlockWithBiometric: () => set({isLocked: false, failedAttempts: 0}),
}));
