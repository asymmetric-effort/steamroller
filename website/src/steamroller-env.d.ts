// Type declarations for the Steamroller website build.
// Replaces vite-env.d.ts — no Vite dependency needed.

// Type declarations for @asymmetric-effort/specifyjs
// The package exports .d.ts files but the package.json exports map
// points to incorrect type paths. These declarations bridge the gap.
declare module "@asymmetric-effort/specifyjs" {
  export const createElement: any;
  export const Fragment: symbol;
  export const Router: any;
  export const Route: any;
  export const Link: any;
  export const useHead: (head: {
    title?: string;
    description?: string;
    keywords?: string;
    author?: string;
    canonical?: string;
    og?: Record<string, string>;
    twitter?: Record<string, string>;
    httpEquiv?: Record<string, string>;
    meta?: Array<{ name?: string; property?: string; content: string }>;
  }) => void;
  export const useState: any;
  export const useEffect: any;
  export const useRef: any;
  export const useMemo: any;
  export const useCallback: any;
  export const useContext: any;
  export const useReducer: any;
  export const useRouter: any;
  export const useParams: any;
  export const useNavigate: any;
  export const h: typeof createElement;
}

declare module "@asymmetric-effort/specifyjs/dom" {
  export function createRoot(container: HTMLElement): {
    render(element: any): void;
    unmount(): void;
  };
  export function render(element: any, container: HTMLElement): void;
}

// CSS module imports
declare module "*.css" {
  const content: string;
  export default content;
}
