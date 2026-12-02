declare const __DEMO__: boolean;

declare namespace chrome {
  namespace storage {
    interface Area {
      get(keys?: string | string[] | null): Promise<Record<string, any>>;
      set(items: Record<string, unknown>): Promise<void>;
      clear(): Promise<void>;
    }
    const local: Area;
    const onChanged: {
      addListener(listener: (changes: Record<string, { oldValue?: any; newValue?: any }>, area: string) => void): void;
      removeListener(listener: (changes: Record<string, { oldValue?: any; newValue?: any }>, area: string) => void): void;
    };
  }
  namespace runtime {
    interface Sender { id?: string; url?: string; tab?: { id?: number } }
    const id: string;
    function getURL(path: string): string;
    function sendMessage(message: unknown): Promise<any>;
    function openOptionsPage(): Promise<void>;
    const onMessage: {
      addListener(listener: (message: any, sender: Sender, respond: (response: any) => void) => boolean): void;
    };
  }
}
