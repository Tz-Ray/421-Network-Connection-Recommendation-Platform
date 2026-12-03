export function signInMethodLabel(providerIds: string[]): string {
  return (
    providerIds
      .map((id) => {
        if (id === 'password') return 'Email and password';
        if (id === 'google.com') return 'Google';
        return id;
      })
      .join(' and ') || 'Unknown'
  );
}

export function hasPasswordProvider(providerIds: string[]): boolean {
  return providerIds.includes('password');
}

function metadataDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatMemberSince(raw?: string | null, locale?: string | string[]): string {
  return (
    metadataDate(raw)?.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' }) ?? '—'
  );
}

export function formatLastSignIn(raw?: string | null, locale?: string | string[]): string {
  return metadataDate(raw)?.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) ?? '—';
}
