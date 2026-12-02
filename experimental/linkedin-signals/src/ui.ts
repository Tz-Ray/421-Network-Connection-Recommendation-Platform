export const element = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing interface element: ${id}`);
  return node as T;
};
export async function message<T = unknown>(payload: unknown): Promise<T> {
  const response = await chrome.runtime.sendMessage(payload);
  if (!response?.ok) throw new Error(response?.error || 'The extension could not save locally. Reload this page and try again.');
  return response.value;
}
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';
