'use client';

import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { getLocalSessionToken } from '../lib/clientSession';

interface Message {
  text: string;
  sender: 'user' | 'bot';
}

const MAX_MESSAGE_LENGTH = 4000;

export default function Chatbox() {
  const [messages, setMessages] = useState<Message[]>([
    { text: 'Halo! Apa yang bisa saya bantu?', sender: 'bot' },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const saveMessage = async (text: string, sender: 'user' | 'bot') => {
    if (!db || !auth?.currentUser) return;
    try {
      const messagesRef = collection(db, 'messages');
      await addDoc(messagesRef, {
        text,
        sender,
        userId: auth.currentUser.uid,
        timestamp: serverTimestamp(),
      });
    } catch (error) {
      console.error('Gagal menyimpan pesan:', error);
    }
  };

  const getAuthToken = async (): Promise<string | null> => {
    if (auth?.currentUser) {
      return auth.currentUser.getIdToken();
    }
    return getLocalSessionToken();
  };

  const handleSendMessage = async () => {
    const trimmedInput = input.trim();
    if (!trimmedInput || isLoading) return;
    if (trimmedInput.length > MAX_MESSAGE_LENGTH) {
      setMessages((prev) => [
        ...prev,
        {
          text: `Pesan terlalu panjang (maksimal ${MAX_MESSAGE_LENGTH} karakter).`,
          sender: 'bot',
        },
      ]);
      return;
    }

    const token = await getAuthToken();
    if (!token) {
      setMessages((prev) => [
        ...prev,
        {
          text: 'Sesi Anda telah berakhir. Silakan login kembali.',
          sender: 'bot',
        },
      ]);
      return;
    }

    const userMessage: Message = { text: trimmedInput, sender: 'user' };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    await saveMessage(trimmedInput, 'user');

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: trimmedInput }),
      });
      const data = (await response.json()) as { text?: string; error?: string };

      if (response.status === 401) {
        setMessages((prev) => [
          ...prev,
          {
            text: 'Sesi login tidak valid. Silakan keluar dan masuk kembali.',
            sender: 'bot',
          },
        ]);
        return;
      }

      if (!response.ok) {
        throw new Error(data.error || 'Gagal mendapatkan jawaban.');
      }

      const text = data.text || 'Maaf, saya tidak dapat memberikan jawaban saat ini.';
      const botMessage: Message = { text, sender: 'bot' };
      setMessages((prev) => [...prev, botMessage]);
      await saveMessage(text, 'bot');
    } catch {
      const errorMessage: Message = {
        text: 'Maaf, terjadi kesalahan saat memproses pesan.',
        sender: 'bot',
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="chat-container">
      <div className="messages">
        {messages.map((message, index) => (
          <div
            key={index}
            className={`flex ${message.sender === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`message ${message.sender === 'user' ? 'user' : 'bot'}`}
            >
              {message.text}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex justify-start">
            <div className="message bot">Bot sedang memproses...</div>
          </div>
        )}
      </div>
      <div className="input-container">
        <input
          type="text"
          placeholder="Ketik pesan..."
          value={input}
          maxLength={MAX_MESSAGE_LENGTH}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
        />
        <button onClick={handleSendMessage} disabled={isLoading}>
          {isLoading ? 'Mengirim...' : 'Kirim'}
        </button>
      </div>
    </div>
  );
}
