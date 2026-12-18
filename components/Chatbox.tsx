'use client';

import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

interface Message {
  text: string;
  sender: 'user' | 'bot';
}

export default function Chatbox() {
  const [messages, setMessages] = useState<Message[]>([
    { text: 'Halo! Apa yang bisa saya bantu?', sender: 'bot' },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false); // State untuk loading status

  // Menyimpan pesan ke Firestore
  const saveMessage = async (text: string, sender: 'user' | 'bot') => {
    if (!db) return;
    try {
      const messagesRef = collection(db, 'messages');
      await addDoc(messagesRef, {
        text,
        sender,
        timestamp: serverTimestamp(),
      });
    } catch (error) {
      console.error('Gagal menyimpan pesan:', error);
    }
  };

  // Fungsi untuk mengirim pesan
  const handleSendMessage = async () => {
    const trimmedInput = input.trim();
    if (!trimmedInput || isLoading) return;

    const userMessage: Message = { text: trimmedInput, sender: 'user' };
    setMessages((prev) => [...prev, userMessage]); // Menambahkan pesan pengguna langsung ke UI
    setInput(''); // Kosongkan input setelah pesan dikirim
    setIsLoading(true); // Menandakan bahwa AI sedang memproses

    await saveMessage(trimmedInput, 'user'); // Menyimpan pesan pengguna ke Firestore

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmedInput }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Gagal mendapatkan jawaban dari Gemini.');
      }

      const text = data.text || 'Maaf, saya tidak dapat memberikan jawaban saat ini.';
      const botMessage: Message = { text, sender: 'bot' };
      setMessages((prev) => [...prev, botMessage]); // Menambahkan balasan bot ke UI
      await saveMessage(text, 'bot'); // Menyimpan pesan bot ke Firestore
    } catch (error) {
      console.error('Gagal mendapatkan jawaban dari Gemini:', error);
      const errorMessage: Message = { text: 'Maaf, terjadi kesalahan.', sender: 'bot' };
      setMessages((prev) => [...prev, errorMessage]); // Menampilkan pesan error dari bot
    } finally {
      setIsLoading(false); // Menandakan bahwa AI sudah selesai memproses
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
