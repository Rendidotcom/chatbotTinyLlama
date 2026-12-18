import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../firebase';
import { setLocalSessionToken } from '../lib/clientSession';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(auth ? false : null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (auth) return;
    let active = true;
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data: { needsSetup?: boolean }) => {
        if (active) {
          setNeedsSetup(Boolean(data.needsSetup));
        }
      })
      .catch(() => {
        if (active) {
          setError('Gagal memeriksa status autentikasi.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleFirebaseLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!auth) return;
    setIsSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      router.push('/');
    } catch {
      setError('Email atau password tidak valid.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLocalAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsSetup) {
      if (passcode.length < 8) {
        setError('Passcode minimal 8 karakter.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setError('Konfirmasi passcode tidak cocok.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = (await response.json()) as { token?: string; error?: string };

      if (!response.ok || !data.token) {
        setError(data.error || 'Autentikasi gagal.');
        return;
      }

      setLocalSessionToken(data.token);
      router.push('/');
    } catch {
      setError('Terjadi kesalahan saat menghubungi server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!auth) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <form
          onSubmit={handleLocalAuth}
          className="bg-white p-8 rounded-2xl shadow-md w-full max-w-sm space-y-4"
        >
          <h2 className="text-2xl font-bold text-center text-gray-800">
            {needsSetup ? 'Buat Passcode Akses' : 'Login Akses'}
          </h2>
          {needsSetup === null ? (
            <p className="text-sm text-gray-600 text-center">Memeriksa status...</p>
          ) : (
            <>
              <p className="text-xs text-gray-600 text-center">
                {needsSetup
                  ? 'Atur passcode pertama kali untuk melindungi akses chatbot Anda.'
                  : 'Masukkan passcode untuk mengakses chatbot.'}
              </p>
              {error && <p className="text-sm text-red-600 text-center">{error}</p>}
              <input
                type="password"
                placeholder="Passcode (min. 8 karakter)"
                className="w-full p-3 border rounded-md"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                minLength={needsSetup ? 8 : 1}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                required
              />
              {needsSetup && (
                <input
                  type="password"
                  placeholder="Konfirmasi Passcode"
                  className="w-full p-3 border rounded-md"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  minLength={8}
                  autoComplete="new-password"
                  required
                />
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-blue-600 text-white p-3 rounded-md hover:bg-blue-700 disabled:opacity-50"
              >
                {isSubmitting
                  ? 'Memproses...'
                  : needsSetup
                  ? 'Simpan & Masuk'
                  : 'Masuk'}
              </button>
            </>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100">
      <form
        onSubmit={handleFirebaseLogin}
        className="bg-white p-8 rounded-2xl shadow-md w-full max-w-sm space-y-4"
      >
        <h2 className="text-2xl font-bold text-center text-gray-800">Login</h2>
        {error && <p className="text-sm text-red-600 text-center">{error}</p>}
        <input
          type="email"
          placeholder="Email"
          className="w-full p-3 border rounded-md"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
        <input
          type="password"
          placeholder="Password"
          className="w-full p-3 border rounded-md"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full bg-blue-600 text-white p-3 rounded-md hover:bg-blue-700 disabled:opacity-50"
        >
          {isSubmitting ? 'Memproses...' : 'Login'}
        </button>
        <p className="text-sm text-center">
          Belum punya akun?{' '}
          <Link href="/register" className="text-blue-600 underline">
            Daftar di sini
          </Link>
        </p>
      </form>
    </div>
  );
}
