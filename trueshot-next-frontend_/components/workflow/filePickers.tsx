'use client';

import React, { useRef } from 'react';

type Props = {
  accept?: string;
  disabled?: boolean;
  onPick: (file: File) => void | Promise<void>;
  children: (open: () => void) => React.ReactNode;
};

export function FilePicker({ accept = 'image/*', disabled, onPick, children }: Props) {
  const ref = useRef<HTMLInputElement | null>(null);

  function open() {
    if (disabled) return;
    ref.current?.click();
  }

  async function onChange(ev: React.ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    await onPick(f);
  }

  return (
    <>
      {children(open)}
      <input
        ref={ref}
        type="file"
        accept={accept}
        onChange={onChange}
        style={{ display: 'none' }}
      />
    </>
  );
}
