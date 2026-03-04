// Type augmentation for Bun import.meta.glob
declare global {
  interface ImportMeta {
    glob(pattern: string): Record<string, () => any>;
  }
}

export {};