'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { getLocalSessionToken, setLocalSessionToken } from '../lib/clientSession';
import Chatbox from '../components/Chatbox';
import Popup from '../components/Popup';

export default function Home() {
  const router = useRouter();
  const [isPopupOpen, setPopupOpen] = useState(false);
  const [isUserAuthenticated, setIsUserAuthenticated] = useState<boolean | null>(null);

  useEffect(() => {
    if (!auth) {
      const token = getLocalSessionToken();
      if (!token) {
        router.replace('/login');
      } else {
        setPopupOpen(true);
        setIsUserAuthenticated(true);
      }
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        router.replace('/login');
      } else {
        setPopupOpen(true);
        setIsUserAuthenticated(true);
      }
    });

    return () => unsubscribe();
  }, [router]);

  const closePopup = () => {
    setPopupOpen(false);
  };

  const handleLogout = async () => {
    if (auth) {
      await signOut(auth);
    } else {
      setLocalSessionToken(null);
    }
    router.replace('/login');
  };

  if (isUserAuthenticated !== true) {
    return (
      <main className="flex flex-col items-center justify-center min-h-screen bg-gray-100">
        <h1 className="text-3xl font-bold mb-8 text-gray-800">Loading...</h1>
      </main>
    );
  }

  return (
    <main className="flex flex-col items-center justify-center min-h-screen bg-gray-100 w-full px-4">
      <div className="w-11/12 max-w-lg flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-gray-800 mb-0 text-left">
          Selamat datang di Teman Lama Chatbot!
        </h1>
        <button
          type="button"
          onClick={handleLogout}
          className="text-sm text-gray-600 hover:text-gray-900 underline ml-4 shrink-0"
        >
          Keluar
        </button>
      </div>
      <Chatbox />
      <Popup isOpen={isPopupOpen} onClose={closePopup} />
    </main>
  );
}
