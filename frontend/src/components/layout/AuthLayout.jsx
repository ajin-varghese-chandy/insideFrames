import React from 'react';
import { Card } from 'flowbite-react';
import Brand from './Brand';

const authCardTheme = {
  root: { children: 'flex flex-col gap-5 p-6 sm:p-8' },
};

export default function AuthLayout({ title, children }) {
  return (
    <main className="grid min-h-screen place-items-center bg-gray-50 px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <Brand />
        </div>
        <Card className="rounded-xl shadow-sm" theme={authCardTheme}>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">{title}</h1>
          {children}
        </Card>
      </div>
    </main>
  );
}
