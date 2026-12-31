export function trialDate(value: string) {
  return (
    /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

export function subscriptionAllows(stage: string, end: string, now = new Date()) {
  if (stage === 'Active') return true;
  if (stage !== 'Trial' || !trialDate(end)) return false;
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Dublin' }).format(now);
  return today <= end;
}

export async function checkAccess(
  control: string,
  token: string,
  identity: { id: string; origin: string },
  send = fetch,
): Promise<number> {
  if (!/^[a-f0-9]{64}$/.test(token) || control === identity.origin) return 503;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await send(control + '/api/client-access', {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(identity),
    });
    if (response.status !== 200) return 503;
    const result = await response.json();
    if (result?.id !== identity.id || result.origin !== identity.origin) return 503;
    return result.allowed === true ? 200 : result.allowed === false ? 403 : 503;
  } catch {
    return 503;
  } finally {
    clearTimeout(timer);
  }
}
