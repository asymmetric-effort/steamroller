;
;
import { createRoot } from "@asymmetric-effort/specifyjs/dom";
;

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(createElement(App, null));
}

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */
;
;
;
;
;

// src/core/fiber.ts



function createHostRootFiber() {
  return createFiber(2 /* HostRoot */, null, null, null, {}, 0);
}




// src/core/reconciler.ts




function isSameType(fiber, element) {
  return fiber.type === element.type;
}


function updateSlot(returnFiber, oldFiber, newChild, lanes) {
  const oldKey = oldFiber !== null ? oldFiber.key : null;
  if (typeof newChild === "string" || typeof newChild === "number") {
    if (oldKey !== null) return null;
    return updateTextNode(returnFiber, oldFiber, newChild, lanes);
  }
  if (isValidElement(newChild)) {
    const element = newChild;
    if (element.key === oldKey) {
      return updateElement(returnFiber, oldFiber, element, lanes);
    }
    return null;
  }
  return null;
}









// src/hooks/hook-state.ts
;
;
;
;
;
;

function getCurrentFiber() {
  return currentlyRenderingFiber;
}
function getCurrentHookIndex() {
  return hookIndex;
}


function getEffectList() {
  return effectListHead;
}


// src/shared/warnings.ts
;
;
;



// src/shared/render-guard.ts
;
;
;
;
;


;
;


;

;
;



// src/hooks/dispatcher.ts
;















;





// src/hooks/install-dispatcher.ts
;



// src/devtools/index.ts
;


// src/core/scheduler-host-config.ts
function getCurrentTime() {
  return typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : (
    /* v8 ignore next */
    Date.now()
  );
}
;
;

;
;

;


// src/shared/aria-warnings.ts


// src/dom/work-loop.ts
;


function performSyncWork(root, children) {
  root.pendingChildren = children;
  performWork(root);
}












function reconcileContextProvider(fiber) {
  const provider = fiber.type;
  const value = fiber.pendingProps.value;
  if (provider._context) {
    provider._context._currentValue = value;
  }
  const children = fiber.pendingProps.children;
  fiber.child = reconcileChildren(fiber, fiber.alternate?.child ?? null, children, 0);
}





;
function isSvgTag(tag) {
  return SVG_TAGS.has(tag);
}
function isCustomElement(dom) {
  return dom.tagName.includes("-");
}
;
;
;














function isHostParent(fiber) {
  return fiber.tag === 3 /* HostComponent */ || fiber.tag === 2 /* HostRoot */;
}



;


// src/dom/create-root.ts



// src/dom/create-portal.ts
function createPortal(children, container, key) {
  return {
    $$typeof: SPEC_ELEMENT_TYPE,
    type: SPEC_PORTAL_TYPE,
    props: { children, container },
    key: key ?? null,
    ref: null
  };
}

// src/dom/flush-sync.ts


// src/dom/legacy.ts
;




};

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */
;
;
;
;
;
;

// src/context/create-context.ts


// src/core/create-ref.ts
function createRef() {
  return { current: null };
}

// src/core/forward-ref.ts
function forwardRef(render) {
  return {
    $$typeof: SPEC_FORWARD_REF_TYPE,
    render,
    displayName: render.displayName || render.name || "ForwardRef"
  };
}

// src/core/memo.ts
function memo(component, compare) {
  return {
    $$typeof: SPEC_MEMO_TYPE,
    type: component,
    compare: compare || null,
    displayName: component.displayName || component.name || "Memo"
  };
}

// src/core/lazy.ts


// src/core/clone-element.ts


// src/core/children.ts
function flattenChildren(children) {
  const result = [];
  const stack = [children];
  while (stack.length > 0) {
    const node = stack.pop();
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        stack.push(node[i]);
      }
    } else {
      result.push(node);
    }
  }
  return result;
}



function onlyChild(children) {
  if (!isValidElement(children)) {
    throw new Error("Children.only: expected a single SpecifyJS element child");
  }
  return children;
}

;

// src/components/component.ts
;
;
;
;


// src/components/error-boundary.ts
;

// src/components/suspense.ts
;

// src/components/strict-mode.ts
var StrictMode = SPEC_STRICT_MODE_TYPE;

// src/components/profiler.ts
var Profiler = SPEC_PROFILER_TYPE;

// src/router/router-context.ts
var RouterContext = createContext({
  pathname: "/",
  params: {},
  /* v8 ignore next 3 */
  navigate: () => {
    throw new Error("useNavigate must be used inside a <Router> component.");
  },
  basePath: ""
});

// src/router/router-store.ts

;
var listeners = /* @__PURE__ */ new Set();



function getSnapshot() {
  return currentSnapshot;
}


// src/router/router-component.ts


// src/router/match-path.ts

function matchPath(pattern, pathname, options) {
  const exact = options?.exact ?? false;
  const normalizedPattern = pattern === "/" ? "/" : stripTrailingSlashes(pattern);
  const normalizedPath = pathname === "/" ? "/" : stripTrailingSlashes(pathname);
  if (normalizedPattern === "/") {
    const isExact2 = normalizedPath === "/";
    if (exact && !isExact2) {
      return null;
    }
    return {
      params: {},
      isExact: isExact2,
      path: pattern,
      url: "/"
    };
  }
  const patternSegments = normalizedPattern.split("/").filter(Boolean);
  const pathSegments = normalizedPath.split("/").filter(Boolean);
  const hasWildcard = patternSegments[patternSegments.length - 1] === "*";
  if (!hasWildcard && exact && pathSegments.length !== patternSegments.length) {
    return null;
  }
  if (!hasWildcard && pathSegments.length < patternSegments.length) {
    return null;
  }
  const params = {};
  const matchedSegments = [];
  for (let i = 0; i < patternSegments.length; i++) {
    const patternSeg = patternSegments[i];
    if (patternSeg === "*") {
      const remaining = pathSegments.slice(i).join("/");
      params["*"] = remaining;
      return {
        params,
        isExact: true,
        path: pattern,
        url: "/" + pathSegments.join("/")
      };
    }
    if (i >= pathSegments.length) {
      return null;
    }
    const pathSeg = pathSegments[i];
    if (patternSeg.startsWith(":")) {
      const paramName = patternSeg.slice(1);
      params[paramName] = decodeURIComponent(pathSeg);
      matchedSegments.push(pathSeg);
      continue;
    }
    if (patternSeg.toLowerCase() !== pathSeg.toLowerCase()) {
      return null;
    }
    matchedSegments.push(pathSeg);
  }
  const matchedUrl = "/" + matchedSegments.join("/");
  const isExact = pathSegments.length === patternSegments.length;
  if (exact && !isExact) {
    return null;
  }
  return {
    params,
    isExact,
    path: pattern,
    url: matchedUrl
  };
}

// src/router/route-component.ts


// src/router/link-component.ts


// src/router/use-router.ts
function useRouter() {
  return useContext(RouterContext);
}

// src/router/use-params.ts
function useParams() {
  return useContext(RouterContext).params;
}

// src/router/use-navigate.ts
function useNavigate() {
  return useContext(RouterContext).navigate;
}

// src/shared/act.ts


// src/features/feature-flags.ts
;


function useFeatureFlags() {
  return useContext(FeatureFlagContext);
}


};

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */

// src/shared/types.ts
var SPEC_ELEMENT_TYPE = Symbol.for("spec.element");
var SPEC_FRAGMENT_TYPE = Symbol.for("spec.fragment");
var SPEC_PORTAL_TYPE = Symbol.for("spec.portal");
var SPEC_PROVIDER_TYPE = Symbol.for("spec.provider");
var SPEC_CONSUMER_TYPE = Symbol.for("spec.consumer");
var SPEC_FORWARD_REF_TYPE = Symbol.for("spec.forward_ref");
var SPEC_MEMO_TYPE = Symbol.for("spec.memo");
var SPEC_LAZY_TYPE = Symbol.for("spec.lazy");
var SPEC_SUSPENSE_TYPE = Symbol.for("spec.suspense");
var SPEC_STRICT_MODE_TYPE = Symbol.for("spec.strict_mode");
var SPEC_PROFILER_TYPE = Symbol.for("spec.profiler");


};

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */

// src/hooks/use-media-query.ts


// src/hooks/use-window-size.ts
;
;
var listenerAttached = false;
function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w === currentSize.width && h === currentSize.height) return;
  currentSize = { width: w, height: h };
  for (const cb of listeners) cb();
}
function subscribe(callback) {
  listeners.add(callback);
  if (!listenerAttached && typeof window !== "undefined") {
    window.addEventListener("resize", handleResize);
    listenerAttached = true;
  }
  return () => {
    listeners.delete(callback);
    if (listeners.size === 0 && listenerAttached) {
      window.removeEventListener("resize", handleResize);
      listenerAttached = false;
    }
  };
}
function getSnapshot() {
  return currentSize;
}
function getServerSnapshot() {
  return { width: 0, height: 0 };
}
function useWindowSize() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

// src/hooks/breakpoints.ts
;
;
function getBreakpoints() {
  return { ...breakpoints };
}

function breakpointQuery(name) {
  return `(min-width: ${breakpoints[name]}px)`;
}

// src/hooks/use-breakpoint.ts
var BREAKPOINT_ORDER = ["2xl", "xl", "lg", "md", "sm", "xs"];
function useBreakpoint() {
  const match2xl = useMediaQuery(breakpointQuery("2xl"));
  const matchXl = useMediaQuery(breakpointQuery("xl"));
  const matchLg = useMediaQuery(breakpointQuery("lg"));
  const matchMd = useMediaQuery(breakpointQuery("md"));
  const matchSm = useMediaQuery(breakpointQuery("sm"));
  if (match2xl) return "2xl";
  if (matchXl) return "xl";
  if (matchLg) return "lg";
  if (matchMd) return "md";
  if (matchSm) return "sm";
  return "xs";
}


// src/hooks/index.ts
;


function useState(initialState) {
  return resolveDispatcher().useState(initialState);
}
function useEffect(create, deps) {
  return resolveDispatcher().useEffect(create, deps);
}
function useContext(context) {
  return resolveDispatcher().useContext(context);
}
function useReducer(reducer, initialArg, init) {
  return resolveDispatcher().useReducer(reducer, initialArg, init);
}

function useMemo(factory, deps) {
  return resolveDispatcher().useMemo(factory, deps);
}
function useRef(initialValue) {
  return resolveDispatcher().useRef(initialValue);
}
function useImperativeHandle(ref, createHandle, deps) {
  return resolveDispatcher().useImperativeHandle(ref, createHandle, deps);
}
function useLayoutEffect(create, deps) {
  return resolveDispatcher().useLayoutEffect(create, deps);
}
function useDebugValue(value, format) {
  return resolveDispatcher().useDebugValue(value, format);
}
function useId() {
  return resolveDispatcher().useId();
}
function useDeferredValue(value) {
  return resolveDispatcher().useDeferredValue(value);
}
function useTransition() {
  return resolveDispatcher().useTransition();
}
function useSyncExternalStore(subscribe2, getSnapshot2, getServerSnapshot2) {
  return resolveDispatcher().useSyncExternalStore(subscribe2, getSnapshot2, getServerSnapshot2);
}
function useInsertionEffect(create, deps) {
  return resolveDispatcher().useInsertionEffect(create, deps);
}

// src/hooks/use-head.ts

function escapeCssAttr(s) {
  return s.replace(/["\\]/g, "\\$&");
}
function setMeta(attr, key, content) {
  const selector = `meta[${attr}="${escapeCssAttr(key)}"]`;
  let el = document.querySelector(selector);
  const existed = el !== null;
  const prevContent = el?.content;
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = content;
  return () => {
    if (existed && prevContent !== void 0) {
      el.content = prevContent;
    } else if (!existed) {
      el.remove();
    }
  };
}



};

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */
;
;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);


};