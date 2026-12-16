'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Field, readForm, Select } from '@/components/ui/Field';
import { Problem } from '@/components/ui/State';
import type { Input } from '@/contract/v1';
import { api, useTask } from '@/lib/data';
import { DetailFields } from './Correct';

export const MONEY = ['USD', 'EUR', 'GBP', 'CAD', 'MXN'].map((c) => [c, c] as const);

export function NewProduct() {
  const router = useRouter();
  const url = useSearchParams().get('url') ?? '';
  const { run, busy, problem, setProblem } = useTask();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { price: typed, ...f } = readForm(e.currentTarget);
    const price = typed ? Number(typed.replace(',', '.')) : null;
    if (price !== null && !Number.isFinite(price)) return setProblem('Write the price as a number, such as 68 or 68.50.');
    void run(async () => {
      const p = await api('POST /products', { ...(f as unknown as Input<'POST /products'>), url: f.url || null, price }, {}, { key: crypto.randomUUID() });
      router.push(`/products/${p.id}#numbers`);
    });
  };
  return (
    <div className="page">
      <div className="page-head"><h1>Type in a piece</h1><p className="lead">For pages that cannot be read. You add its size chart in the next step.</p></div>
      <form className="form" onSubmit={submit}>
        <div className="fields">
          <DetailFields />
          <Field label="Color" name="colour" maxLength={80} />
          <Field label="Price" name="price" inputMode="decimal" />
          <Select label="Currency" name="currency" options={MONEY} />
          <Field full label="Product page" hint="Optional. Kept as the source." name="url" type="url" defaultValue={url} placeholder="https://" />
        </div>
        <button className="button" disabled={busy}>Keep it and add sizes</button>
        <Problem text={problem} />
      </form>
    </div>
  );
}
