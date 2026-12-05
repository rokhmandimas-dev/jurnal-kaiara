import { useCallback, useState } from 'react';
import { ValidationError } from '../db/repo';
import { describeDbError } from '../db';
import { MediaError } from '../db/media';

/** State formulir sederhana + penanganan galat validasi/penyimpanan. */
export function useForm<T extends Record<string, unknown>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const set = useCallback(
    <K extends keyof T>(key: K) =>
      (v: T[K]) => {
        setValues((s) => ({ ...s, [key]: v }));
        setErrors((e) => {
          if (!e[key as string]) return e;
          const { [key as string]: _drop, ...rest } = e;
          return rest;
        });
      },
    [],
  );

  /** Menjalankan penyimpanan; mengembalikan pesan galat umum bila gagal. */
  const submit = useCallback(async (fn: () => Promise<void>): Promise<string | null> => {
    setSaving(true);
    try {
      await fn();
      return null;
    } catch (e) {
      if (e instanceof ValidationError) {
        setErrors(e.errors);
        return e.message;
      }
      if (e instanceof MediaError) return e.message;
      return describeDbError(e);
    } finally {
      setSaving(false);
    }
  }, []);

  return { values, setValues, set, errors, setErrors, saving, submit };
}
