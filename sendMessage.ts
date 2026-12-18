// sendMessage.ts
import { auth, db } from './firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

interface Message {
  text: string;
  userId: string;
}

export async function sendMessage(message: Message) {
  if (!db || !auth?.currentUser) {
    throw new Error('Authentication required to save message.');
  }

  if (message.userId !== auth.currentUser.uid) {
    throw new Error('Unauthorized message owner.');
  }

  const trimmedText = typeof message.text === 'string' ? message.text.trim() : '';
  if (!trimmedText || trimmedText.length > 4000) {
    throw new Error('Invalid message text.');
  }

  const messagesRef = collection(db, 'messages');
  await addDoc(messagesRef, {
    text: trimmedText,
    userId: auth.currentUser.uid,
    createdAt: serverTimestamp(),
  });
}
