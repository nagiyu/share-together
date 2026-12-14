'use client';

import { useEffect } from 'react';
import { ensureUserRegistered } from '@/lib/userRegistration';

export default function UserRegistrationInitializer() {
  useEffect(() => {
    void ensureUserRegistered();
  }, []);

  return null;
}
