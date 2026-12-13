/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */

// src/core/lanes.ts
var SyncLane = (
  /* .............. */
  1
);
var InputContinuousLane = (
  /* ... */
  2
);
var DefaultLane = (
  /* ........... */
  4
);
var TransitionLane1 = (
  /* ....... */
  8
);
var TransitionLane2 = (
  /* ....... */
  16
);
var RetryLane = (
  /* ............. */
  32
);
var NonIdleLanes = SyncLane | InputContinuousLane | DefaultLane | TransitionLane1 | TransitionLane2 | RetryLane;
function mergeLanes(a, b) {
  return a | b;
}
var nextTransitionLane = TransitionLane1;
function claimNextTransitionLane() {
  const lane = nextTransitionLane;
  nextTransitionLane = lane === TransitionLane1 ? TransitionLane2 : TransitionLane1;
  return lane;
}

// src/core/transitions.ts
var currentUpdateLane = DefaultLane;
var isTransitionPending = false;
var isFlushSyncContext = false;
var transitionCallbacks = [];
function requestUpdateLane() {
  if (isFlushSyncContext) {
    return SyncLane;
  }
  return currentUpdateLane;
}
function enterFlushSyncContext() {
  isFlushSyncContext = true;
}
function exitFlushSyncContext() {
  isFlushSyncContext = false;
}
function startTransition(callback) {
  const prevLane = currentUpdateLane;
  const prevPending = isTransitionPending;
  currentUpdateLane = claimNextTransitionLane();
  isTransitionPending = true;
  try {
    callback();
  } finally {
    currentUpdateLane = prevLane;
    isTransitionPending = prevPending;
    flushTransitions();
  }
}
function flushTransitions() {
  const callbacks = transitionCallbacks;
  transitionCallbacks = [];
  for (const cb of callbacks) {
    cb();
  }
}

// src/shared/component-registry.ts
var typeMap = /* @__PURE__ */ new Map();
var nextTypeIndex = 0;
var enabled = true;
function setComponentIdsEnabled(value) {
  enabled = value;
}
function registerComponentInstance(componentName) {
  if (!enabled) return "";
  let entry = typeMap.get(componentName);
  if (!entry) {
    entry = { name: componentName, index: nextTypeIndex++, instanceCount: 0 };
    typeMap.set(componentName, entry);
    updateGlobalLookup();
  }
  const instanceId = entry.instanceCount++;
  return `s-${entry.index}-${instanceId}`;
}
function resolveComponentId(id) {
  const match = id.match(/^s-(\d+)-(\d+)$/);
  if (!match || !match[1] || !match[2]) return null;
  const typeIndex = parseInt(match[1], 10);
  const instanceId = parseInt(match[2], 10);
  for (const entry of typeMap.values()) {
    if (entry.index === typeIndex) {
      return { typeName: entry.name, typeIndex, instanceId };
    }
  }
  return null;
}
function getComponentTypeTable() {
  return typeMap;
}
function updateGlobalLookup() {
  if (typeof globalThis !== "undefined") {
    const lookup = {};
    for (const entry of typeMap.values()) {
      lookup[entry.index] = entry.name;
    }
    globalThis.__SPECIFYJS_COMPONENTS__ = lookup;
  }
}
function getComponentName(type) {
  if (typeof type === "string") return type;
  if (typeof type === "function") return type.name || "Anonymous";
  if (type === null || type === void 0) return "Unknown";
  return "Component";
}

// src/core/scheduler.ts
var MAX_PENDING_TASKS = 1e4;
var isBatchingUpdates = false;
var pendingTasks = [];
function scheduleUpdate(task) {
  if (isBatchingUpdates) {
    if (pendingTasks.length >= MAX_PENDING_TASKS) {
      if (typeof console !== "undefined" && !(typeof process !== "undefined" && false))
        console.warn(
          "[SpecifyJS] Scheduler: pending task queue exceeded 10000 \u2014 dropping oldest tasks"
        );
      pendingTasks = pendingTasks.slice(-Math.floor(MAX_PENDING_TASKS / 2));
    }
    pendingTasks.push(task);
    return;
  }
  task();
}
function flushPendingTasks() {
  const tasks = pendingTasks;
  pendingTasks = [];
  for (const task of tasks) {
    task();
  }
}
function scheduleMicrotask(fn) {
  if (typeof queueMicrotask === "function") {
    queueMicrotask(fn);
  } else {
    Promise.resolve().then(fn);
  }
}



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



/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */


// src/core/is-valid-element.ts
function isValidElement(object) {
  return typeof object === "object" && object !== null && object.$$typeof === SPEC_ELEMENT_TYPE;
}



/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */


// src/core/create-element.ts
function createElement(type, config, ...children) {
  let key = null;
  let ref = null;
  const props = {};
  if (config != null) {
    if (config.key !== void 0) {
      key = "" + config.key;
    }
    if (config.ref !== void 0) {
      ref = config.ref;
    }
    for (const propName in config) {
      if (Object.prototype.hasOwnProperty.call(config, propName) && propName !== "key" && propName !== "ref" && propName !== "__proto__" && propName !== "constructor" && propName !== "prototype") {
        props[propName] = config[propName];
      }
    }
  }
  if (children.length === 1) {
    props.children = children[0];
  } else if (children.length > 1) {
    props.children = children;
  }
  if (typeof type === "function" && type.defaultProps) {
    const defaultProps = type.defaultProps;
    for (const propName of Object.keys(defaultProps)) {
      if (propName !== "__proto__" && propName !== "constructor" && props[propName] === void 0) {
        props[propName] = defaultProps[propName];
      }
    }
  }
  return {
    $$typeof: SPEC_ELEMENT_TYPE,
    type,
    props,
    key,
    ref
  };
}
function createFactory(type) {
  return (config, ...children) => createElement(type, config ?? null, ...children);
}

// src/core/fragment.ts
var Fragment = SPEC_FRAGMENT_TYPE;



/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */

// src/shared/secure-fetch.ts
var IPV4_LOOPBACK = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
function isLoopbackIPv4(hostname) {
  const m = IPV4_LOOPBACK.exec(hostname);
  if (!m) return false;
  return Number(m[1]) <= 255 && Number(m[2]) <= 255 && Number(m[3]) <= 255;
}
function assertSecureUrl(url) {
  if (url.startsWith("//")) {
    throw new Error(
      `[SpecifyJS] Protocol-relative URL rejected: "${url}". Use an explicit https:// prefix.`
    );
  }
  if (url.startsWith("/") || url.startsWith("./") || url.startsWith("../")) {
    return;
  }
  if (url.startsWith("data:")) {
    if (url.length > 1024 * 1024) {
      throw new Error("[SpecifyJS] secureFetch: data: URI exceeds 1MB limit");
    }
    return;
  }
  let parsed;
  try {
    parsed = new URL(url, typeof window !== "undefined" ? window.location.href : void 0);
  } catch {
    throw new Error(
      `[SpecifyJS] secureFetch: unable to validate URL "${url}". Provide a valid absolute HTTPS URL or a relative path.`
    );
  }
  if (parsed.protocol === "https:") {
    return;
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "0.0.0.0" || isLoopbackIPv4(hostname)) {
    return;
  }
  if (hostname.endsWith(".localhost")) {
    throw new Error(
      `[SpecifyJS] SSRF protection: "${url}" uses a .localhost subdomain which resolves to the loopback interface. Use exact "localhost" instead.`
    );
  }
  throw new Error(
    `[SpecifyJS] Insecure URL rejected: "${url}". SpecifyJS enforces HTTPS-only for all network requests. Use https:// or a relative URL. Localhost URLs are allowed for development.`
  );
}
function secureFetch(input, init) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  assertSecureUrl(url);
  return fetch(input, { redirect: "error", ...init });
}



/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */

// src/hooks/use-media-query.ts
function useMediaQuery(query) {
  const subscribe2 = useCallback(
    (onStoreChange) => {
      if (typeof window === "undefined") return () => {
      };
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onStoreChange);
      return () => mql.removeEventListener("change", onStoreChange);
    },
    [query]
  );
  const getSnapshot2 = useCallback(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia(query).matches;
  }, [query]);
  const getServerSnapshot2 = useCallback(() => false, []);
  return useSyncExternalStore(subscribe2, getSnapshot2, getServerSnapshot2);
}

// src/hooks/use-window-size.ts
var currentSize = typeof window !== "undefined" ? { width: window.innerWidth, height: window.innerHeight } : { width: 0, height: 0 };
var listeners = /* @__PURE__ */ new Set();
var listenerAttached = false;
function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w === currentSize.width && h === currentSize.height) return;
  currentSize = { width: w, height: h };
  for (const cb of listeners) cb();
}
var subscribe = function(callback) {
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
var getSnapshot = function() {
  return currentSize;
}
function getServerSnapshot() {
  return { width: 0, height: 0 };
}
function useWindowSize() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

// src/hooks/breakpoints.ts
var DEFAULT_BREAKPOINTS = {
  xs: 0,
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  "2xl": 1536
};
var breakpoints = { ...DEFAULT_BREAKPOINTS };
function getBreakpoints() {
  return { ...breakpoints };
}
function configureBreakpoints(custom) {
  breakpoints = { ...DEFAULT_BREAKPOINTS, ...custom };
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
function useBreakpointValue(values) {
  const current = useBreakpoint();
  const idx = BREAKPOINT_ORDER.indexOf(current);
  for (let i = idx; i < BREAKPOINT_ORDER.length; i++) {
    const val = values[BREAKPOINT_ORDER[i]];
    if (val !== void 0) return val;
  }
  return void 0;
}

// src/hooks/index.ts
var currentDispatcher = null;
function __setDispatcher(dispatcher) {
  currentDispatcher = dispatcher;
}
function resolveDispatcher() {
  if (currentDispatcher === null) {
    throw new Error(
      "Invalid hook call. Hooks can only be called inside the body of a function component."
    );
  }
  return currentDispatcher;
}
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
function useCallback(callback, deps) {
  return resolveDispatcher().useCallback(callback, deps);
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
function useHead(head) {
  const headRef = useRef(head);
  headRef.current = head;
  const depsKey = JSON.stringify([
    head.title,
    head.description,
    head.keywords,
    head.author,
    head.canonical,
    head.og,
    head.twitter,
    head.httpEquiv,
    head.meta
  ]);
  useEffect(() => {
    const head2 = headRef.current;
    const cleanup = [];
    const prevTitle = document.title;
    if (head2.title) {
      document.title = head2.title;
      cleanup.push(() => {
        document.title = prevTitle;
      });
    }
    if (head2.description) {
      cleanup.push(setMeta("name", "description", head2.description));
    }
    if (head2.keywords) {
      cleanup.push(setMeta("name", "keywords", head2.keywords));
    }
    if (head2.author) {
      cleanup.push(setMeta("name", "author", head2.author));
    }
    if (head2.canonical) {
      const link = document.createElement("link");
      link.rel = "canonical";
      link.href = head2.canonical;
      document.head.appendChild(link);
      cleanup.push(() => link.remove());
    }
    if (head2.og) {
      for (const [key, value] of Object.entries(head2.og)) {
        cleanup.push(setMeta("property", `og:${key}`, value));
      }
    }
    if (head2.twitter) {
      for (const [key, value] of Object.entries(head2.twitter)) {
        cleanup.push(setMeta("name", `twitter:${key}`, value));
      }
    }
    if (head2.httpEquiv) {
      const httpEquivMap = {
        csp: "Content-Security-Policy",
        referrer: "Referrer-Policy",
        contentType: "X-Content-Type-Options",
        frameOptions: "X-Frame-Options",
        cacheControl: "Cache-Control"
      };
      for (const [key, value] of Object.entries(head2.httpEquiv)) {
        if (value === void 0) continue;
        const httpEquivName = httpEquivMap[key] ?? key;
        cleanup.push(setHttpEquivMeta(httpEquivName, value));
      }
    }
    if (head2.meta) {
      for (const tag of head2.meta) {
        if (tag.name) {
          cleanup.push(setMeta("name", tag.name, tag.content));
        } else if (tag.property) {
          cleanup.push(setMeta("property", tag.property, tag.content));
        }
      }
    }
    return () => {
      for (const fn of cleanup) fn();
    };
  }, [depsKey]);
}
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
function setHttpEquivMeta(httpEquiv, content) {
  const selector = `meta[http-equiv="${escapeCssAttr(httpEquiv)}"]`;
  let el = document.querySelector(selector);
  const existed = el !== null;
  const prevContent = el?.content;
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("http-equiv", httpEquiv);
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



/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */







// src/context/create-context.ts
function createContext(defaultValue) {
  const context = {
    $$typeof: Symbol.for("spec.context"),
    Provider: null,
    Consumer: null,
    _currentValue: defaultValue,
    _defaultValue: defaultValue
  };
  const provider = {
    $$typeof: SPEC_PROVIDER_TYPE,
    _context: context
  };
  const consumer = {
    $$typeof: SPEC_CONSUMER_TYPE,
    _context: context
  };
  context.Provider = provider;
  context.Consumer = consumer;
  return context;
}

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
function lazy(factory) {
  const payload = {
    _status: "pending",
    _result: void 0
  };
  const init = () => {
    if (payload._status === "resolved") {
      return payload._result;
    }
    if (payload._status === "rejected") {
      throw payload._result;
    }
    const promise = factory();
    payload._status = "pending";
    promise.then(
      (module) => {
        payload._status = "resolved";
        payload._result = module.default;
      },
      (error) => {
        payload._status = "rejected";
        payload._result = error;
      }
    );
    throw promise;
  };
  return {
    $$typeof: SPEC_LAZY_TYPE,
    _payload: payload,
    _init: init,
    displayName: "Lazy"
  };
}

// src/core/clone-element.ts
function cloneElement(element, config, ...children) {
  if (!isValidElement(element)) {
    throw new Error("cloneElement: argument must be a valid SpecifyJS element");
  }
  let key = element.key;
  let ref = element.ref;
  const props = { ...element.props };
  if (config != null) {
    if (config.key !== void 0) {
      key = "" + config.key;
    }
    if (config.ref !== void 0) {
      ref = config.ref;
    }
    for (const propName in config) {
      if (Object.prototype.hasOwnProperty.call(config, propName) && propName !== "key" && propName !== "ref" && propName !== "__proto__" && propName !== "constructor" && propName !== "prototype") {
        props[propName] = config[propName];
      }
    }
  }
  if (children.length === 1) {
    props.children = children[0];
  } else if (children.length > 1) {
    props.children = children;
  }
  return {
    $$typeof: SPEC_ELEMENT_TYPE,
    type: element.type,
    props,
    key,
    ref
  };
}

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
function mapChildren(children, fn) {
  const flat = flattenChildren(children);
  const result = [];
  for (let i = 0; i < flat.length; i++) {
    const child = flat[i];
    if (child == null || typeof child === "boolean") {
      continue;
    }
    result.push(fn(child, i));
  }
  return result;
}
function forEachChildren(children, fn) {
  const flat = flattenChildren(children);
  let index = 0;
  for (const child of flat) {
    if (child == null || typeof child === "boolean") {
      continue;
    }
    fn(child, index++);
  }
}
function countChildren(children) {
  const flat = flattenChildren(children);
  let count = 0;
  for (const child of flat) {
    if (child != null && typeof child !== "boolean") {
      count++;
    }
  }
  return count;
}
function onlyChild(children) {
  if (!isValidElement(children)) {
    throw new Error("Children.only: expected a single SpecifyJS element child");
  }
  return children;
}
function toArray(children) {
  const flat = flattenChildren(children);
  return flat.filter((child) => child != null && typeof child !== "boolean");
}
var Children = {
  map: mapChildren,
  forEach: forEachChildren,
  count: countChildren,
  only: onlyChild,
  toArray
};

// src/components/component.ts
var Component = class {
  constructor(props) {
    // Set by the reconciler
    this._fiber = null;
    this._pendingState = [];
    this._forceUpdate = false;
    this.props = props;
    this.state = {};
    this.context = void 0;
  }
  setState(updater, callback) {
    this._pendingState.push(updater);
    this._enqueueUpdate(callback);
  }
  forceUpdate(callback) {
    this._forceUpdate = true;
    this._enqueueUpdate(callback);
  }
  render() {
    return null;
  }
  // Internal: replaced by the reconciler when the instance is mounted
  _enqueueUpdate(_callback) {
  }
};
Component.prototype.isSpecComponent = true;
var PureComponent = class extends Component {
  shouldComponentUpdate(nextProps, nextState) {
    return !shallowEqual(this.props, nextProps) || !shallowEqual(this.state, nextState);
  }
};
PureComponent.prototype.isPureSpecComponent = true;
function shallowEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) {
    return false;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  const objA = a;
  const objB = b;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key) || !Object.is(objA[key], objB[key])) {
      return false;
    }
  }
  return true;
}

// src/components/error-boundary.ts
var ErrorBoundary = class extends Component {
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  componentDidCatch(error, info) {
    this.props.onError?.(error, info);
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children ?? null;
  }
};

// src/components/suspense.ts
var Suspense = SPEC_SUSPENSE_TYPE;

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
function getHashPath() {
  const hash = typeof window !== "undefined" ? window.location.hash : "";
  const path = hash.replace(/^#\/?/, "/");
  return path === "" ? "/" : path;
}
var currentSnapshot = {
  pathname: getHashPath(),
  /* v8 ignore next */
  hash: typeof window !== "undefined" ? window.location.hash : ""
};
var listeners = /* @__PURE__ */ new Set();
function emitChange() {
  currentSnapshot = {
    pathname: getHashPath(),
    /* v8 ignore next */
    hash: typeof window !== "undefined" ? window.location.hash : ""
  };
  for (const listener of listeners) {
    listener();
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("hashchange", emitChange);
}
var subscribe = function(callback) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
var getSnapshot = function() {
  return currentSnapshot;
}
function navigate(to, options) {
  const hashPath = to.startsWith("#") ? to : "#" + to;
  if (options?.replace) {
    const url = window.location.pathname + window.location.search + hashPath;
    window.history.replaceState(null, "", url);
  } else {
    window.location.hash = hashPath;
  }
  emitChange();
}

// src/router/router-component.ts
function Router(props) {
  const [pathname, setPathname] = useState(() => getSnapshot().pathname);
  useEffect(() => {
    setPathname(getSnapshot().pathname);
    const unsubscribe = subscribe(() => {
      setPathname(getSnapshot().pathname);
    });
    return unsubscribe;
  }, []);
  const nav = useCallback((...args) => {
    navigate(args[0], args[1]);
  }, []);
  const value = useMemo(
    () => ({
      pathname,
      params: {},
      navigate: nav,
      basePath: ""
    }),
    [pathname, nav]
  );
  return createElement(RouterContext.Provider, { value }, props.children);
}

// src/router/match-path.ts
function stripTrailingSlashes(s) {
  let end = s.length;
  while (end > 1 && s.charCodeAt(end - 1) === 47) {
    end--;
  }
  return end === s.length ? s : s.slice(0, end);
}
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
function Route(props) {
  const router = useContext(RouterContext);
  const fullPattern = router.basePath + props.path;
  const match = matchPath(fullPattern, router.pathname, {
    exact: props.exact ?? false
  });
  const nestedValue = useMemo(
    () => ({
      pathname: router.pathname,
      params: {
        ...router.params,
        ...match ? match.params : {}
      },
      navigate: router.navigate,
      basePath: match ? match.url : router.basePath
    }),
    [router.pathname, router.navigate, router.params, router.basePath, match]
  );
  if (!match) return null;
  for (const key of Object.keys(router.params)) {
    if (!(key in nestedValue.params)) {
      nestedValue.params[key] = router.params[key];
    }
  }
  const content = props.component ? createElement(props.component, { ...nestedValue.params }) : props.children;
  return createElement(RouterContext.Provider, { value: nestedValue }, content);
}

// src/router/link-component.ts
function Link(props) {
  const { to, className, activeClassName, exact, children, ...rest } = props;
  const router = useContext(RouterContext);
  const isActive = matchPath(to, router.pathname, { exact: exact ?? false }) !== null;
  const handleClick = useCallback(
    ((...args) => {
      const e = args[0];
      e.preventDefault();
      router.navigate(to);
    }),
    [to, router.navigate]
  );
  const cls = [className, isActive ? activeClassName : null].filter(Boolean).join(" ") || void 0;
  return createElement(
    "a",
    {
      ...rest,
      href: "#" + to,
      onClick: handleClick,
      className: cls
    },
    children
  );
}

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
function act(callback) {
  const result = callback();
  flushPendingTasks();
  if (result && typeof result.then === "function") {
    result.then(() => {
      flushPendingTasks();
    });
  }
}

// src/features/feature-flags.ts
var FeatureFlagContext = createContext({
  flags: {},
  isEnabled: () => false,
  setFlag: () => {
  },
  loading: false
});
function FeatureFlagProvider(props) {
  const [flags, setFlags] = useState(() => ({ ...props.defaults }));
  const [loading, setLoading] = useState(!!props.url);
  useEffect(() => {
    if (!props.url) return;
    let cancelled = false;
    setLoading(true);
    secureFetch(props.url).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }).then((json) => {
      if (!cancelled && typeof json === "object" && json !== null) {
        const safe = {};
        for (const k of Object.keys(json)) {
          if (k !== "__proto__" && k !== "constructor" && k !== "prototype") {
            safe[k] = json[k] === true;
          }
        }
        setFlags((prev) => ({ ...prev, ...safe }));
      }
      if (!cancelled) setLoading(false);
    }).catch(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [props.url]);
  const isEnabled = useCallback(
    ((...args) => {
      const flag = args[0];
      return flags[flag] === true;
    }),
    [flags]
  );
  const setFlag = useCallback(
    ((...args) => {
      const flag = args[0];
      const enabled = args[1];
      setFlags((prev) => ({ ...prev, [flag]: enabled }));
    }),
    []
  );
  const value = {
    flags,
    isEnabled,
    setFlag,
    loading
  };
  return createElement(FeatureFlagContext.Provider, { value }, props.children);
}
function FeatureGate(props) {
  const { isEnabled } = useContext(FeatureFlagContext);
  return isEnabled(props.flag) ? props.children : props.fallback ?? null;
}
function useFeatureFlags() {
  return useContext(FeatureFlagContext);
}



/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);



/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */










/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */






// src/core/fiber.ts
function getFiberTag(type) {
  if (typeof type === "string") {
    return 3 /* HostComponent */;
  }
  if (typeof type === "function") {
    if (type.prototype?.isSpecComponent) {
      return 1 /* ClassComponent */;
    }
    return 0 /* FunctionComponent */;
  }
  if (typeof type === "symbol") {
    if (type === SPEC_FRAGMENT_TYPE) return 5 /* Fragment */;
    if (type === SPEC_SUSPENSE_TYPE) return 11 /* SuspenseComponent */;
    if (type === SPEC_STRICT_MODE_TYPE) return 5 /* Fragment */;
    if (type === SPEC_PROFILER_TYPE) return 12 /* Profiler */;
    if (type === SPEC_PORTAL_TYPE) return 13 /* Portal */;
  }
  if (typeof type === "object" && type !== null) {
    const $$typeof = type.$$typeof;
    if ($$typeof === SPEC_FORWARD_REF_TYPE) return 8 /* ForwardRef */;
    if ($$typeof === SPEC_MEMO_TYPE) return 9 /* MemoComponent */;
    if ($$typeof === SPEC_PROVIDER_TYPE) return 6 /* ContextProvider */;
    if ($$typeof === SPEC_CONSUMER_TYPE) return 7 /* ContextConsumer */;
  }
  return 3 /* HostComponent */;
}
function createFiberFromElement(element, lanes = 0) {
  const tag = getFiberTag(element.type);
  return createFiber(tag, element.type, element.key, element.ref, element.props, lanes);
}
function createFiberFromText(content, lanes = 0) {
  return createFiber(
    4 /* HostText */,
    null,
    null,
    null,
    { text: content },
    lanes
  );
}
function createHostRootFiber() {
  return createFiber(2 /* HostRoot */, null, null, null, {}, 0);
}
function createFiber(tag, type, key, ref, pendingProps, lanes) {
  return {
    tag,
    type,
    key,
    ref,
    stateNode: null,
    pendingProps,
    memoizedProps: null,
    memoizedState: null,
    return: null,
    child: null,
    sibling: null,
    index: 0,
    alternate: null,
    effectTag: 0 /* NoEffect */,
    updateQueue: null,
    dependencies: null,
    lanes,
    childLanes: 0
  };
}
function createWorkInProgress(current, pendingProps) {
  let wip = current.alternate;
  if (wip === null) {
    wip = createFiber(
      current.tag,
      current.type,
      current.key,
      current.ref,
      pendingProps,
      current.lanes
    );
    wip.stateNode = current.stateNode;
    wip.alternate = current;
    current.alternate = wip;
  } else {
    wip.pendingProps = pendingProps;
    wip.effectTag = 0 /* NoEffect */;
    wip.child = null;
    wip.sibling = null;
  }
  wip.memoizedProps = current.memoizedProps;
  wip.memoizedState = current.memoizedState;
  wip.updateQueue = current.updateQueue;
  wip.lanes = current.lanes;
  wip.childLanes = current.childLanes;
  return wip;
}
function coerceToFiberChildren(children) {
  const result = [];
  const stack = [children];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node == null || typeof node === "boolean") continue;
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        stack.push(node[i]);
      }
      continue;
    }
    if (isValidElement(node)) {
      result.push(node);
    } else if (typeof node === "string" || typeof node === "number") {
      result.push(node);
    }
  }
  return result;
}

// src/core/reconciler.ts
function reconcileChildren(returnFiber, currentFirstChild, newChildren, lanes) {
  const elements = coerceToFiberChildren(newChildren);
  if (elements.length === 0) {
    deleteRemainingChildren(returnFiber, currentFirstChild);
    return null;
  }
  if (elements.length === 1 && !Array.isArray(elements[0])) {
    return reconcileSingleChild(returnFiber, currentFirstChild, elements[0], lanes);
  }
  return reconcileChildArray(returnFiber, currentFirstChild, elements, lanes);
}
function reconcileSingleChild(returnFiber, currentFirstChild, element, lanes) {
  if (typeof element === "string" || typeof element === "number") {
    return reconcileSingleTextNode(returnFiber, currentFirstChild, element, lanes);
  }
  const key = element.key;
  let child = currentFirstChild;
  while (child !== null) {
    if (child.key === key) {
      if (isSameType(child, element)) {
        deleteRemainingChildren(returnFiber, child.sibling);
        const existing = useFiber(child, element.props);
        existing.ref = element.ref;
        existing.return = returnFiber;
        return existing;
      }
      deleteRemainingChildren(returnFiber, child);
      break;
    } else {
      deleteChild(returnFiber, child);
    }
    child = child.sibling;
  }
  const created = createFiberFromElement(element, lanes);
  created.ref = element.ref;
  created.return = returnFiber;
  created.effectTag = 1 /* Placement */;
  return created;
}
function reconcileSingleTextNode(returnFiber, currentFirstChild, content, lanes) {
  if (currentFirstChild !== null && currentFirstChild.tag === 4 /* HostText */) {
    deleteRemainingChildren(returnFiber, currentFirstChild.sibling);
    const existing = useFiber(currentFirstChild, { text: content });
    existing.return = returnFiber;
    return existing;
  }
  deleteRemainingChildren(returnFiber, currentFirstChild);
  const created = createFiberFromText(content, lanes);
  created.return = returnFiber;
  created.effectTag = 1 /* Placement */;
  return created;
}
function reconcileChildArray(returnFiber, currentFirstChild, newChildren, lanes) {
  let resultingFirstChild = null;
  let previousNewFiber = null;
  let oldFiber = currentFirstChild;
  let newIdx = 0;
  let lastPlacedIndex = 0;
  let nextOldFiber = null;
  for (; oldFiber !== null && newIdx < newChildren.length; newIdx++) {
    if (oldFiber.index > newIdx) {
      nextOldFiber = oldFiber;
      oldFiber = null;
    } else {
      nextOldFiber = oldFiber.sibling;
    }
    const newChild = newChildren[newIdx];
    const newFiber = updateSlot(returnFiber, oldFiber, newChild, lanes);
    if (newFiber === null) {
      if (oldFiber === null) {
        oldFiber = nextOldFiber;
      }
      break;
    }
    if (oldFiber && newFiber.alternate === null) {
      deleteChild(returnFiber, oldFiber);
    }
    lastPlacedIndex = placeChild(newFiber, lastPlacedIndex, newIdx);
    if (previousNewFiber === null) {
      resultingFirstChild = newFiber;
    } else {
      previousNewFiber.sibling = newFiber;
    }
    previousNewFiber = newFiber;
    oldFiber = nextOldFiber;
  }
  if (newIdx === newChildren.length) {
    deleteRemainingChildren(returnFiber, oldFiber);
    return resultingFirstChild;
  }
  if (oldFiber === null) {
    for (; newIdx < newChildren.length; newIdx++) {
      const newFiber = createChild(returnFiber, newChildren[newIdx], lanes);
      if (newFiber === null) continue;
      lastPlacedIndex = placeChild(newFiber, lastPlacedIndex, newIdx);
      if (previousNewFiber === null) {
        resultingFirstChild = newFiber;
      } else {
        previousNewFiber.sibling = newFiber;
      }
      previousNewFiber = newFiber;
    }
    return resultingFirstChild;
  }
  const existingChildren = mapRemainingChildren(oldFiber);
  for (; newIdx < newChildren.length; newIdx++) {
    const newChild = newChildren[newIdx];
    const newFiber = updateFromMap(returnFiber, existingChildren, newChild, newIdx, lanes);
    if (newFiber !== null) {
      if (newFiber.alternate !== null) {
        const key = newFiber.key !== null ? newFiber.key : newIdx;
        existingChildren.delete(key);
      }
      lastPlacedIndex = placeChild(newFiber, lastPlacedIndex, newIdx);
      if (previousNewFiber === null) {
        resultingFirstChild = newFiber;
      } else {
        previousNewFiber.sibling = newFiber;
      }
      previousNewFiber = newFiber;
    }
  }
  existingChildren.forEach((child) => {
    deleteChild(returnFiber, child);
  });
  return resultingFirstChild;
}
function isSameType(fiber, element) {
  return fiber.type === element.type;
}
function useFiber(fiber, pendingProps) {
  const clone = createWorkInProgressFromFiber(fiber, pendingProps);
  clone.index = 0;
  clone.sibling = null;
  return clone;
}
function createWorkInProgressFromFiber(current, pendingProps) {
  let wip = current.alternate;
  if (wip === null) {
    wip = {
      ...current,
      pendingProps,
      effectTag: 0 /* NoEffect */,
      child: null,
      sibling: null,
      alternate: current
    };
    current.alternate = wip;
  } else {
    wip.pendingProps = pendingProps;
    wip.effectTag = 0 /* NoEffect */;
    wip.child = null;
    wip.sibling = null;
  }
  wip.memoizedProps = current.memoizedProps;
  wip.memoizedState = current.memoizedState;
  wip.updateQueue = current.updateQueue;
  return wip;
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
function updateTextNode(returnFiber, current, content, lanes) {
  if (current === null || current.tag !== 4 /* HostText */) {
    const created = createFiberFromText(content, lanes);
    created.return = returnFiber;
    created.effectTag = 1 /* Placement */;
    return created;
  }
  const existing = useFiber(current, { text: content });
  existing.return = returnFiber;
  return existing;
}
function updateElement(returnFiber, current, element, lanes) {
  if (current !== null && current.type === element.type) {
    const existing = useFiber(current, element.props);
    existing.ref = element.ref;
    existing.return = returnFiber;
    return existing;
  }
  const created = createFiberFromElement(element, lanes);
  created.ref = element.ref;
  created.return = returnFiber;
  created.effectTag = 1 /* Placement */;
  return created;
}
function createChild(returnFiber, newChild, lanes) {
  if (typeof newChild === "string" || typeof newChild === "number") {
    const created = createFiberFromText(newChild, lanes);
    created.return = returnFiber;
    created.effectTag = 1 /* Placement */;
    return created;
  }
  if (isValidElement(newChild)) {
    const created = createFiberFromElement(newChild, lanes);
    created.ref = newChild.ref;
    created.return = returnFiber;
    created.effectTag = 1 /* Placement */;
    return created;
  }
  return null;
}
function placeChild(fiber, lastPlacedIndex, newIndex) {
  fiber.index = newIndex;
  const current = fiber.alternate;
  if (current !== null) {
    const oldIndex = current.index;
    if (oldIndex < lastPlacedIndex) {
      fiber.effectTag = 1 /* Placement */;
      return lastPlacedIndex;
    }
    return oldIndex;
  }
  fiber.effectTag = 1 /* Placement */;
  return lastPlacedIndex;
}
function deleteChild(returnFiber, childToDelete) {
  childToDelete.effectTag = 4 /* Deletion */;
  if (!returnFiber.updateQueue) {
    returnFiber.updateQueue = [];
  }
  returnFiber.updateQueue.push(childToDelete);
}
function deleteRemainingChildren(returnFiber, currentFirstChild) {
  let child = currentFirstChild;
  while (child !== null) {
    deleteChild(returnFiber, child);
    child = child.sibling;
  }
}
function mapRemainingChildren(currentFirstChild) {
  const map = /* @__PURE__ */ new Map();
  let child = currentFirstChild;
  while (child !== null) {
    const key = child.key !== null ? child.key : child.index;
    map.set(key, child);
    child = child.sibling;
  }
  return map;
}
function updateFromMap(returnFiber, existingChildren, newChild, newIndex, lanes) {
  if (typeof newChild === "string" || typeof newChild === "number") {
    const matchedFiber = existingChildren.get(newIndex) || null;
    return updateTextNode(returnFiber, matchedFiber, newChild, lanes);
  }
  if (isValidElement(newChild)) {
    const element = newChild;
    const key = element.key !== null ? element.key : newIndex;
    const matchedFiber = existingChildren.get(key) || null;
    return updateElement(returnFiber, matchedFiber, element, lanes);
  }
  return null;
}

// src/hooks/hook-state.ts
var currentlyRenderingFiber = null;
var workInProgressHook = null;
var currentHook = null;
var hookIndex = 0;
var effectListHead = null;
var effectListTail = null;
function setCurrentFiber(fiber) {
  currentlyRenderingFiber = fiber;
  workInProgressHook = null;
  currentHook = null;
  hookIndex = 0;
  effectListHead = null;
  effectListTail = null;
}
function getCurrentFiber() {
  return currentlyRenderingFiber;
}
function getCurrentHookIndex() {
  return hookIndex;
}
function allocateHook() {
  let hook;
  if (currentlyRenderingFiber === null) {
    throw new Error("Hooks can only be called inside a function component.");
  }
  const alternate = currentlyRenderingFiber.alternate;
  if (alternate !== null) {
    if (currentHook === null) {
      currentHook = alternate.memoizedState ?? null;
    } else {
      currentHook = currentHook.next;
    }
    if (currentHook === null) {
      throw new Error("Rendered more hooks than during the previous render.");
    }
    hook = {
      memoizedState: currentHook.memoizedState,
      queue: currentHook.queue,
      next: null
    };
  } else {
    hook = {
      memoizedState: null,
      queue: null,
      next: null
    };
  }
  if (workInProgressHook === null) {
    currentlyRenderingFiber.memoizedState = hook;
    workInProgressHook = hook;
  } else {
    workInProgressHook.next = hook;
    workInProgressHook = hook;
  }
  hookIndex++;
  return hook;
}
function pushEffect(tag, create, destroy, deps) {
  const effect = {
    tag,
    create,
    destroy,
    deps,
    next: null
  };
  if (effectListTail === null) {
    effectListHead = effect;
    effectListTail = effect;
  } else {
    effectListTail.next = effect;
    effectListTail = effect;
  }
  return effect;
}
function getEffectList() {
  return effectListHead;
}
function areDepsEqual(prevDeps, nextDeps) {
  if (prevDeps === void 0 || nextDeps === void 0) {
    return false;
  }
  if (prevDeps.length !== nextDeps.length) {
    return false;
  }
  for (let i = 0; i < prevDeps.length; i++) {
    if (!Object.is(prevDeps[i], nextDeps[i])) {
      return false;
    }
  }
  return true;
}

// src/shared/warnings.ts
var MAX_WARNINGS = 1e3;
var warnedMessages = /* @__PURE__ */ new Set();
var IS_PRODUCTION = typeof process !== "undefined" && typeof process.env !== "undefined" && false;
function warn(message) {
  if (IS_PRODUCTION) return;
  if (warnedMessages.has(message)) return;
  if (warnedMessages.size >= MAX_WARNINGS) return;
  warnedMessages.add(message);
  if (typeof console !== "undefined") {
    console.warn(`[SpecifyJS] ${message}`);
  }
}
function error(message) {
  if (IS_PRODUCTION) return;
  if (typeof console !== "undefined") {
    console.error(`[SpecifyJS] ${message}`);
  }
}

// src/shared/render-guard.ts
var MAX_RENDERS_PER_CYCLE = 50;
var MAX_EFFECTS_PER_CYCLE = 25;
var UNSTABLE_DEPS_THRESHOLD = 5;
var fiberRenderCounts = /* @__PURE__ */ new WeakMap();
var currentCycleId = 0;
function beginRenderCycle() {
  currentCycleId++;
}
function trackRender(fiber, componentName) {
  let entry = fiberRenderCounts.get(fiber);
  if (!entry || entry.cycleId !== currentCycleId) {
    entry = { count: 0, cycleId: currentCycleId };
    fiberRenderCounts.set(fiber, entry);
  }
  entry.count++;
  if (entry.count > MAX_RENDERS_PER_CYCLE) {
    const msg = `Maximum update depth exceeded. Component "${componentName}" re-rendered ${entry.count} times in a single cycle. This usually means a useEffect or setState call is creating an infinite loop. Check that useEffect dependencies are stable (use useMemo/useCallback for objects/arrays).`;
    error(msg);
    entry.count = 0;
    throw new Error(`[SpecifyJS] ${msg}`);
  }
}
var fiberEffectCounts = /* @__PURE__ */ new WeakMap();
var currentCommitId = 0;
function beginCommitCycle() {
  currentCommitId++;
}
function trackEffect(fiber, componentName) {
  let entry = fiberEffectCounts.get(fiber);
  if (!entry || entry.commitId !== currentCommitId) {
    entry = { count: 0, commitId: currentCommitId };
    fiberEffectCounts.set(fiber, entry);
  }
  entry.count++;
  if (entry.count > MAX_EFFECTS_PER_CYCLE) {
    warn(
      `Effect cycle detected in "${componentName}". Effects fired ${entry.count} times in a single commit. This may indicate an effect that triggers a state update on every run. Ensure effect dependencies are correct and stable.`
    );
  }
}
var fiberDepsHistory = /* @__PURE__ */ new WeakMap();
function trackEffectDeps(fiber, hookIndex2, deps, depsChanged, componentName) {
  if (!deps) return;
  let fiberMap = fiberDepsHistory.get(fiber);
  if (!fiberMap) {
    fiberMap = /* @__PURE__ */ new Map();
    fiberDepsHistory.set(fiber, fiberMap);
  }
  let history = fiberMap.get(hookIndex2);
  if (!history) {
    history = { consecutiveChanges: 0, lastDepsKey: "", warned: false };
    fiberMap.set(hookIndex2, history);
  }
  if (depsChanged) {
    history.consecutiveChanges++;
  } else {
    history.consecutiveChanges = 0;
  }
  if (history.consecutiveChanges >= UNSTABLE_DEPS_THRESHOLD && !history.warned) {
    history.warned = true;
    warn(
      `Unstable useEffect dependencies in "${componentName}" (hook #${hookIndex2}). Dependencies changed on ${history.consecutiveChanges} consecutive renders. This may cause unnecessary effect re-runs. Wrap objects/arrays in useMemo and functions in useCallback to stabilize references.`
    );
  }
}
var fiberStateSetCounts = /* @__PURE__ */ new WeakMap();
var currentFrameId = 0;
function beginFrame() {
  currentFrameId++;
}
function trackStateUpdate(fiber, componentName) {
  let entry = fiberStateSetCounts.get(fiber);
  if (!entry || entry.frameId !== currentFrameId) {
    entry = { count: 0, frameId: currentFrameId };
    fiberStateSetCounts.set(fiber, entry);
  }
  entry.count++;
  if (entry.count === 100) {
    warn(
      `Rapid state updates in "${componentName}": setState called ${entry.count} times in a single frame. This may indicate a loop or missing dependency optimization.`
    );
  }
}

// src/hooks/dispatcher.ts
var rerenderFiber = null;
function setRerenderCallback(cb) {
  rerenderFiber = cb;
}
function getCurrentFiberForDispatch() {
  const fiber = getCurrentFiber();
  if (!fiber) {
    throw new Error("Invalid hook call.");
  }
  return fiber;
}
function markFiberWithLane(fiber, lane) {
  fiber.lanes = mergeLanes(fiber.lanes, lane);
  let node = fiber.return;
  while (node !== null) {
    node.childLanes = mergeLanes(node.childLanes, lane);
    node = node.return;
  }
}
function useStateImpl(initialState) {
  const hook = allocateHook();
  if (hook.queue === null) {
    const initial = typeof initialState === "function" ? initialState() : initialState;
    hook.memoizedState = initial;
    hook.queue = [];
  }
  const queue = hook.queue;
  if (queue.length > 0) {
    let state2 = hook.memoizedState;
    for (const update of queue) {
      const action = update.action;
      state2 = typeof action === "function" ? action(state2) : action;
    }
    hook.memoizedState = state2;
    queue.length = 0;
  }
  const state = hook.memoizedState;
  const fiber = getCurrentFiberForDispatch();
  const setState = (action) => {
    const compName = (typeof fiber.type === "function" ? getComponentName(fiber.type) || fiber.type.name : "") || "Anonymous";
    trackStateUpdate(fiber, compName);
    const lane = requestUpdateLane();
    if (queue.length >= 1e4) {
      if (typeof console !== "undefined" && !(typeof process !== "undefined" && false))
        console.warn("[SpecifyJS] Hook update queue exceeded 10000 \u2014 dropping oldest updates");
      queue.splice(0, queue.length - 5e3);
    }
    queue.push({ action });
    markFiberWithLane(fiber, lane);
    if (rerenderFiber) {
      scheduleUpdate(() => rerenderFiber(fiber));
    }
  };
  return [state, setState];
}
function useReducerImpl(reducer, initialArg, init) {
  const hook = allocateHook();
  if (hook.queue === null) {
    hook.memoizedState = init ? init(initialArg) : initialArg;
    hook.queue = [];
  }
  const queue = hook.queue;
  if (queue.length > 0) {
    let state2 = hook.memoizedState;
    for (const update of queue) {
      state2 = reducer(state2, update.action);
    }
    hook.memoizedState = state2;
    queue.length = 0;
  }
  const state = hook.memoizedState;
  const fiber = getCurrentFiberForDispatch();
  const dispatch = (action) => {
    const dName = (typeof fiber.type === "function" ? getComponentName(fiber.type) || fiber.type.name : "") || "Anonymous";
    trackStateUpdate(fiber, dName);
    const lane = requestUpdateLane();
    queue.push({ action });
    markFiberWithLane(fiber, lane);
    if (rerenderFiber) {
      scheduleUpdate(() => rerenderFiber(fiber));
    }
  };
  return [state, dispatch];
}
function useEffectImpl(tag, create, deps) {
  const hook = allocateHook();
  const hIdx = getCurrentHookIndex();
  const prevState = hook.memoizedState;
  const prevDestroy = prevState?.effect?.destroy ?? null;
  if (prevState !== null && deps !== void 0) {
    const depsMatch = areDepsEqual(prevState.deps, deps);
    const fiber = getCurrentFiber();
    if (fiber) {
      const cName = (typeof fiber.type === "function" ? getComponentName(fiber.type) || fiber.type.name : "") || "Anonymous";
      trackEffectDeps(fiber, hIdx, deps, !depsMatch, cName);
    }
    if (depsMatch) {
      pushEffect(0 /* NoEffect */, create, prevDestroy, deps);
      return;
    }
  }
  const effect = pushEffect(1 /* HasEffect */ | tag, create, prevDestroy, deps);
  hook.memoizedState = { deps, effect };
}
function useEffectDispatch(create, deps) {
  useEffectImpl(4 /* Passive */, create, deps);
}
function useLayoutEffectDispatch(create, deps) {
  useEffectImpl(2 /* Layout */, create, deps);
}
function useInsertionEffectDispatch(create, deps) {
  useEffectImpl(8 /* Insertion */, create, deps);
}
function useContextImpl(context) {
  allocateHook();
  return context._currentValue;
}
function useCallbackImpl(callback, deps) {
  const hook = allocateHook();
  const prevState = hook.memoizedState;
  if (prevState !== null) {
    if (areDepsEqual(prevState[1], deps)) {
      return prevState[0];
    }
  }
  hook.memoizedState = [callback, deps];
  return callback;
}
function useMemoImpl(factory, deps) {
  const hook = allocateHook();
  const prevState = hook.memoizedState;
  if (prevState !== null) {
    if (areDepsEqual(prevState[1], deps)) {
      return prevState[0];
    }
  }
  const value = factory();
  hook.memoizedState = [value, deps];
  return value;
}
function useRefImpl(initialValue) {
  const hook = allocateHook();
  if (hook.memoizedState === null) {
    const ref = { current: initialValue };
    hook.memoizedState = ref;
  }
  return hook.memoizedState;
}
function useImperativeHandleImpl(ref, createHandle, deps) {
  useEffectImpl(
    2 /* Layout */,
    () => {
      const handle = createHandle();
      if (ref !== null) {
        if (typeof ref === "function") {
          ref(handle);
          return () => ref(null);
        }
        ref.current = handle;
        return () => {
          ref.current = null;
        };
      }
      return void 0;
    },
    deps
  );
}
function useDebugValueImpl(_value, _format) {
}
var idCounter = 0;
function useIdImpl() {
  const hook = allocateHook();
  if (hook.memoizedState === null) {
    hook.memoizedState = `:l${idCounter++}:`;
  }
  return hook.memoizedState;
}
function useDeferredValueImpl(value) {
  const [deferredValue, setDeferredValue] = useStateImpl(value);
  useEffectImpl(
    4 /* Passive */,
    () => {
      startTransition(() => {
        setDeferredValue(value);
      });
    },
    [value]
  );
  return deferredValue;
}
function useTransitionImpl() {
  const [isPending, setIsPending] = useStateImpl(false);
  const startTransition2 = useCallbackImpl(
    ((callback) => {
      setIsPending(true);
      startTransition(() => {
        setIsPending(false);
        callback();
      });
    }),
    [setIsPending]
  );
  return [isPending, startTransition2];
}
function useSyncExternalStoreImpl(subscribe, getSnapshot, _getServerSnapshot) {
  const hook = allocateHook();
  const fiber = getCurrentFiberForDispatch();
  const value = getSnapshot();
  hook.memoizedState = value;
  useEffectImpl(
    4 /* Passive */,
    () => {
      const unsubscribe = subscribe(() => {
        const nextValue = getSnapshot();
        if (!Object.is(hook.memoizedState, nextValue)) {
          hook.memoizedState = nextValue;
          if (rerenderFiber) {
            scheduleUpdate(() => rerenderFiber(fiber));
          }
        }
      });
      return unsubscribe;
    },
    [subscribe, getSnapshot]
  );
  return value;
}

// src/hooks/install-dispatcher.ts
var HooksDispatcher = {
  useState: useStateImpl,
  useEffect: useEffectDispatch,
  useContext: useContextImpl,
  useReducer: useReducerImpl,
  useCallback: useCallbackImpl,
  useMemo: useMemoImpl,
  useRef: useRefImpl,
  useImperativeHandle: useImperativeHandleImpl,
  useLayoutEffect: useLayoutEffectDispatch,
  useDebugValue: useDebugValueImpl,
  useId: useIdImpl,
  useDeferredValue: useDeferredValueImpl,
  useTransition: useTransitionImpl,
  useSyncExternalStore: useSyncExternalStoreImpl,
  useInsertionEffect: useInsertionEffectDispatch
};
function installDispatcher() {
  __setDispatcher(HooksDispatcher);
}
function uninstallDispatcher() {
  __setDispatcher(null);
}

// src/devtools/index.ts
var devToolsHook = null;
function notifyDevToolsOfCommit(root) {
  devToolsHook?.onCommitFiberRoot?.(root);
}

// src/core/scheduler-host-config.ts
function getCurrentTime() {
  return typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : (
    /* v8 ignore next */
    Date.now()
  );
}
var FRAME_YIELD_MS = 5;
var deadline = 0;
function resetDeadline() {
  deadline = getCurrentTime() + FRAME_YIELD_MS;
}
var scheduledCallback = null;
var isMessageLoopRunning = false;
function performWorkUntilDeadline() {
  if (scheduledCallback !== null) {
    resetDeadline();
    const cb = scheduledCallback;
    let hasMoreWork = false;
    try {
      const continuation = cb();
      if (typeof continuation === "function") {
        scheduledCallback = continuation;
        hasMoreWork = true;
      } else {
        scheduledCallback = null;
      }
    } catch (err) {
      scheduledCallback = null;
      isMessageLoopRunning = false;
      throw err;
    }
    if (hasMoreWork) {
      schedulePerformWorkUntilDeadline();
    } else {
      isMessageLoopRunning = false;
    }
  } else {
    isMessageLoopRunning = false;
  }
}
var schedulePerformWorkUntilDeadline;
if (typeof MessageChannel !== "undefined") {
  const channel = new MessageChannel();
  channel.port1.onmessage = performWorkUntilDeadline;
  schedulePerformWorkUntilDeadline = () => {
    channel.port2.postMessage(null);
  };
} else {
  schedulePerformWorkUntilDeadline = () => {
    setTimeout(performWorkUntilDeadline, 0);
  };
}

// src/shared/aria-warnings.ts
function checkAriaCompliance(tag, props) {
  if (typeof process !== "undefined" && false) return;
  if (tag === "button" && !props.children && !props["aria-label"] && !props["aria-labelledby"]) {
    warn(
      `<button> without text content or aria-label. Add text, aria-label, or aria-labelledby for accessibility.`
    );
  }
  if (tag === "img" && props.alt === void 0) {
    warn(
      `<img> without alt attribute. Add alt="" for decorative images or descriptive text for informative images.`
    );
  }
  if ((tag === "input" || tag === "select" || tag === "textarea") && !props["aria-label"] && !props["aria-labelledby"] && !props.id) {
    warn(
      `<${tag}> without aria-label, aria-labelledby, or id (for label[for]). Form controls need accessible names.`
    );
  }
  if ((tag === "div" || tag === "span") && props.onClick && !props.role) {
    warn(
      `<${tag}> with onClick but no role attribute. Add role="button" and tabIndex={0} for keyboard accessibility.`
    );
  }
  if (props.role === "button" && props.tabIndex === void 0 && tag !== "button") {
    warn(
      `Element with role="button" but no tabIndex. Add tabIndex={0} to make it keyboard-focusable.`
    );
  }
  if (props.role === "dialog" && !props["aria-label"] && !props["aria-labelledby"]) {
    warn(`Element with role="dialog" needs aria-label or aria-labelledby.`);
  }
  if (tag === "a" && props.target === "_blank" && !props.rel) {
    warn(`<a target="_blank"> without rel attribute. Add rel="noopener noreferrer" for security.`);
  }
  if (props.role === "tablist" && !props["aria-label"] && !props["aria-labelledby"]) {
    warn(`Element with role="tablist" needs aria-label or aria-labelledby.`);
  }
}

// src/dom/work-loop.ts
var fiberRoots = /* @__PURE__ */ new Map();
function createFiberRoot(container) {
  const rootFiber = createHostRootFiber();
  rootFiber.stateNode = container;
  const root = {
    containerNode: container,
    current: rootFiber,
    pendingChildren: null,
    callbackScheduled: false,
    // Lane-based concurrent scheduling (initialized to idle)
    pendingLanes: 0,
    suspendedLanes: 0,
    expirationTimes: new Array(8).fill(-1),
    callbackNode: null,
    callbackPriority: 0,
    // Hydration
    isHydrating: false
  };
  return root;
}
function scheduleRender(root, children) {
  root.pendingChildren = children;
  if (!root.callbackScheduled) {
    root.callbackScheduled = true;
    scheduleMicrotask(() => {
      root.callbackScheduled = false;
      performWork(root);
    });
  }
}
function performSyncWork(root, children) {
  root.pendingChildren = children;
  performWork(root);
}
function scheduleUpdateOnFiber(fiber) {
  let node = fiber;
  while (node?.return) {
    node = node.return;
  }
  if (node && node.stateNode) {
    const fRoot = findRootForContainer(node.stateNode);
    if (fRoot) {
      scheduleRender(fRoot, fRoot.pendingChildren);
    }
  }
}
function installPersistentRerenderCallback() {
  setRerenderCallback((fiber) => {
    scheduleUpdateOnFiber(fiber);
  });
}
function performWork(root) {
  beginRenderCycle();
  beginFrame();
  installPersistentRerenderCallback();
  if (root.isHydrating) {
    activeHydrationRoot = root;
    hydrationCursor.clear();
  }
  const currentRoot = root.current;
  const wip = createWorkInProgress(currentRoot, {
    children: root.pendingChildren
  });
  workLoopSync(wip);
  commitRoot(root, wip);
  root.current = wip;
  if (root.isHydrating) {
    root.isHydrating = false;
    activeHydrationRoot = null;
    hydrationCursor.clear();
  }
}
function workLoopSync(startFiber) {
  let unitOfWork = startFiber;
  while (unitOfWork !== null) {
    unitOfWork = performUnitOfWork(unitOfWork);
  }
}
function findRootForContainer(container) {
  for (const [, root] of fiberRoots) {
    if (root.containerNode === container) {
      return root;
    }
  }
  return null;
}
function performUnitOfWork(fiber) {
  beginWork(fiber);
  if (fiber.child !== null) {
    return fiber.child;
  }
  let current = fiber;
  while (current !== null) {
    completeWork(current);
    if (current.sibling !== null) {
      return current.sibling;
    }
    current = current.return;
  }
  return null;
}
function beginWork(fiber) {
  if (activeHydrationRoot !== null && fiber.stateNode === null) {
    if (fiber.tag === 3 /* HostComponent */ || fiber.tag === 4 /* HostText */) {
      const parentNode = findHostParentForHydration(fiber, activeHydrationRoot.containerNode);
      if (parentNode) {
        if (fiber.tag === 3 /* HostComponent */) {
          const existing = tryHydrateInstance(fiber, parentNode);
          if (existing) {
            fiber.stateNode = existing;
          }
        } else {
          const existing = tryHydrateText(parentNode);
          if (existing) {
            fiber.stateNode = existing;
          }
        }
      }
    }
  }
  switch (fiber.tag) {
    case 2 /* HostRoot */:
      reconcileHostRoot(fiber);
      break;
    case 3 /* HostComponent */:
      reconcileHostComponent(fiber);
      break;
    case 4 /* HostText */:
      break;
    case 0 /* FunctionComponent */:
      reconcileFunctionComponent(fiber);
      break;
    case 1 /* ClassComponent */:
      reconcileClassComponent(fiber);
      break;
    case 5 /* Fragment */:
      if (fiber.type === SPEC_STRICT_MODE_TYPE) {
        strictModeDepth++;
      }
      reconcileFragment(fiber);
      break;
    case 6 /* ContextProvider */:
      reconcileContextProvider(fiber);
      break;
    case 8 /* ForwardRef */:
      reconcileForwardRef(fiber);
      break;
    case 9 /* MemoComponent */:
      reconcileMemoComponent(fiber);
      break;
    default:
      reconcileFragment(fiber);
      break;
  }
}
function reconcileHostRoot(fiber) {
  const children = fiber.pendingProps.children;
  fiber.child = reconcileChildren(fiber, fiber.alternate?.child ?? null, children, 0);
}
function reconcileHostComponent(fiber) {
  const children = fiber.pendingProps.children;
  fiber.child = reconcileChildren(fiber, fiber.alternate?.child ?? null, children, 0);
}
function reconcileFunctionComponent(fiber) {
  installDispatcher();
  setCurrentFiber(fiber);
  const Component = fiber.type;
  const componentName = getComponentName(Component) || Component.name || "Anonymous";
  trackRender(fiber, componentName);
  if (strictModeDepth > 0 && fiber.alternate === null) {
    Component(fiber.pendingProps);
    setCurrentFiber(fiber);
  }
  const children = Component(fiber.pendingProps);
  const effects = getEffectList();
  fiber.dependencies = effects;
  setCurrentFiber(null);
  uninstallDispatcher();
  fiber.child = reconcileChildren(fiber, fiber.alternate?.child ?? null, children, 0);
}
function reconcileClassComponent(fiber) {
  const Constructor = fiber.type;
  let instance;
  if (fiber.stateNode === null) {
    instance = new Constructor(fiber.pendingProps);
    fiber.stateNode = instance;
    instance._fiber = fiber;
    instance._enqueueUpdate = function(callback) {
      scheduleUpdateOnFiber(fiber);
      if (typeof callback === "function") {
        scheduleMicrotask(callback);
      }
    };
  } else {
    instance = fiber.stateNode;
    instance.props = fiber.pendingProps;
    instance._fiber = fiber;
  }
  if (instance._pendingState.length > 0 || instance._forceUpdate) {
    let nextState = instance.state;
    for (const update of instance._pendingState) {
      if (typeof update === "function") {
        const partial = update(nextState, instance.props);
        if (partial !== null) {
          nextState = { ...nextState, ...partial };
        }
      } else {
        nextState = { ...nextState, ...update };
      }
    }
    instance._pendingState = [];
    const shouldUpdate = instance._forceUpdate || !instance.shouldComponentUpdate || instance.shouldComponentUpdate(instance.props, nextState);
    instance.state = nextState;
    instance._forceUpdate = false;
    if (!shouldUpdate) {
      fiber.child = cloneFiberSubtree(fiber.alternate?.child ?? null, fiber);
      return;
    }
  }
  const children = instance.render();
  fiber.child = reconcileChildren(fiber, fiber.alternate?.child ?? null, children, 0);
}
function reconcileFragment(fiber) {
  const children = fiber.pendingProps.children;
  fiber.child = reconcileChildren(fiber, fiber.alternate?.child ?? null, children, 0);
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
function reconcileForwardRef(fiber) {
  const { render: render2 } = fiber.type;
  installDispatcher();
  setCurrentFiber(fiber);
  const children = render2(fiber.pendingProps, fiber.ref);
  const effects = getEffectList();
  fiber.dependencies = effects;
  setCurrentFiber(null);
  uninstallDispatcher();
  fiber.child = reconcileChildren(fiber, fiber.alternate?.child ?? null, children, 0);
}
function reconcileMemoComponent(fiber) {
  const { type: innerType, compare } = fiber.type;
  if (fiber.alternate !== null) {
    const prevProps = fiber.alternate.memoizedProps;
    const nextProps = fiber.pendingProps;
    if (prevProps !== null) {
      const shouldSkip = compare ? compare(prevProps, nextProps) : shallowPropsEqual(prevProps, nextProps);
      if (shouldSkip) {
        fiber.child = cloneFiberSubtree(fiber.alternate.child, fiber);
        return;
      }
    }
  }
  installDispatcher();
  setCurrentFiber(fiber);
  const children = innerType(fiber.pendingProps);
  const effects = getEffectList();
  fiber.dependencies = effects;
  setCurrentFiber(null);
  uninstallDispatcher();
  fiber.child = reconcileChildren(fiber, fiber.alternate?.child ?? null, children, 0);
}
function shallowPropsEqual(a, b) {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (key === "children") continue;
    if (!Object.is(a[key], b[key])) return false;
  }
  return true;
}
function cloneFiberSubtree(source, parent) {
  if (source === null) return null;
  const rootClone = cloneOneFiber(source, parent);
  const stack = [];
  let srcChild = source.child;
  if (srcChild) {
    stack.push({ source: srcChild, cloneParent: rootClone });
  }
  while (stack.length > 0) {
    const { source: src, cloneParent } = stack.pop();
    let currentSrc = src;
    let prevClone = null;
    while (currentSrc !== null) {
      const clone = cloneOneFiber(currentSrc, cloneParent);
      if (prevClone) {
        prevClone.sibling = clone;
      } else {
        cloneParent.child = clone;
      }
      if (currentSrc.child) {
        stack.push({ source: currentSrc.child, cloneParent: clone });
      }
      prevClone = clone;
      currentSrc = currentSrc.sibling;
    }
  }
  return rootClone;
}
function cloneOneFiber(source, parent) {
  const clone = {
    ...source,
    return: parent,
    alternate: source,
    child: null,
    sibling: null,
    effectTag: 0 /* NoEffect */,
    pendingProps: source.memoizedProps ?? source.pendingProps
  };
  source.alternate = clone;
  return clone;
}
var SVG_TAGS = /* @__PURE__ */ new Set([
  "svg",
  "circle",
  "clipPath",
  "defs",
  "ellipse",
  "g",
  "line",
  "linearGradient",
  "mask",
  "path",
  "pattern",
  "polygon",
  "polyline",
  "radialGradient",
  "rect",
  "stop",
  "text",
  "tspan",
  "use",
  "image",
  "symbol",
  "foreignObject",
  "desc",
  "title",
  "metadata",
  "marker",
  "filter",
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feConvolveMatrix",
  "feDiffuseLighting",
  "feDisplacementMap",
  "feFlood",
  "feGaussianBlur",
  "feImage",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "feSpecularLighting",
  "feTile",
  "feTurbulence",
  "animate",
  "animateMotion",
  "animateTransform",
  "set"
]);
function isSvgTag(tag) {
  return SVG_TAGS.has(tag);
}
function isCustomElement(dom) {
  return dom.tagName.includes("-");
}
var strictModeDepth = 0;
var activeHydrationRoot = null;
var hydrationCursor = /* @__PURE__ */ new Map();
function getNextHydratableChild(parent) {
  let child = parent.firstChild;
  while (child !== null) {
    if (child.nodeType === 1 || child.nodeType === 3) {
      return child;
    }
    child = child.nextSibling;
  }
  return null;
}
function getNextHydratableSibling(node) {
  let sibling = node.nextSibling;
  while (sibling !== null) {
    if (sibling.nodeType === 1 || sibling.nodeType === 3) {
      return sibling;
    }
    sibling = sibling.nextSibling;
  }
  return null;
}
function tryHydrateInstance(fiber, parentNode) {
  let candidate = hydrationCursor.get(parentNode) ?? getNextHydratableChild(parentNode);
  if (candidate === null) return null;
  while (candidate !== null && candidate.nodeType !== 1) {
    candidate = getNextHydratableSibling(candidate);
  }
  if (candidate === null) return null;
  const element = candidate;
  if (element.tagName.toLowerCase() !== fiber.type.toLowerCase()) {
    return null;
  }
  hydrationCursor.set(parentNode, getNextHydratableSibling(element));
  return element;
}
function tryHydrateText(parentNode) {
  let candidate = hydrationCursor.get(parentNode) ?? getNextHydratableChild(parentNode);
  if (candidate === null) return null;
  while (candidate !== null && candidate.nodeType !== 3) {
    candidate = getNextHydratableSibling(candidate);
  }
  if (candidate === null) return null;
  const textNode = candidate;
  hydrationCursor.set(parentNode, getNextHydratableSibling(textNode));
  return textNode;
}
function findHostParentForHydration(fiber, rootContainer) {
  let parent = fiber.return;
  while (parent !== null) {
    if (parent.tag === 3 /* HostComponent */ && parent.stateNode) {
      return parent.stateNode;
    }
    if (parent.tag === 2 /* HostRoot */) {
      return rootContainer;
    }
    parent = parent.return;
  }
  return rootContainer;
}
function completeWork(fiber) {
  switch (fiber.tag) {
    case 3 /* HostComponent */: {
      if (fiber.stateNode === null) {
        const tag = fiber.type;
        const domNode = isSvgTag(tag) ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
        updateDOMProperties(domNode, {}, fiber.pendingProps);
        checkAriaCompliance(tag, fiber.pendingProps);
        {
          let ancestor = fiber.return;
          while (ancestor !== null) {
            if (ancestor.tag === 0 /* FunctionComponent */ || ancestor.tag === 1 /* ClassComponent */ || ancestor.tag === 8 /* ForwardRef */ || ancestor.tag === 9 /* MemoComponent */) {
              if (ancestor.child === fiber) {
                const componentName = getComponentName(ancestor.type);
                const cid = registerComponentInstance(componentName);
                if (cid) domNode.setAttribute("data-cid", cid);
              }
              break;
            }
            if (ancestor.tag === 3 /* HostComponent */ || ancestor.tag === 2 /* HostRoot */) {
              break;
            }
            ancestor = ancestor.return;
          }
        }
        fiber.stateNode = domNode;
        appendAllChildren(domNode, fiber);
      } else if (activeHydrationRoot !== null && fiber.alternate === null) {
        updateDOMProperties(fiber.stateNode, {}, fiber.pendingProps);
        fiber.effectTag = 0 /* NoEffect */;
      } else {
        const domNode = fiber.stateNode;
        if (fiber.alternate) {
          updateDOMProperties(domNode, fiber.alternate.memoizedProps || {}, fiber.pendingProps);
        }
      }
      fiber.memoizedProps = fiber.pendingProps;
      break;
    }
    case 4 /* HostText */: {
      const text = String(fiber.pendingProps.text);
      if (fiber.stateNode === null) {
        fiber.stateNode = document.createTextNode(text);
      } else if (activeHydrationRoot !== null && fiber.alternate === null) {
        const existing = fiber.stateNode;
        if (existing.nodeValue !== text) {
          existing.nodeValue = text;
        }
        fiber.effectTag = 0 /* NoEffect */;
      } else {
        fiber.stateNode.nodeValue = text;
      }
      fiber.memoizedProps = fiber.pendingProps;
      break;
    }
    case 2 /* HostRoot */:
    case 0 /* FunctionComponent */:
    case 1 /* ClassComponent */:
    case 5 /* Fragment */:
    case 6 /* ContextProvider */:
    case 8 /* ForwardRef */:
    case 9 /* MemoComponent */:
      if (fiber.type === SPEC_STRICT_MODE_TYPE) {
        strictModeDepth--;
      }
      fiber.memoizedProps = fiber.pendingProps;
      break;
  }
}
function appendAllChildren(parent, fiber) {
  let child = fiber.child;
  while (child !== null) {
    if (child.tag === 3 /* HostComponent */ || child.tag === 4 /* HostText */) {
      if (child.stateNode) {
        parent.appendChild(child.stateNode);
      }
    } else if (child.child !== null) {
      child.child.return = child;
      child = child.child;
      continue;
    }
    if (child === fiber) return;
    while (child.sibling === null) {
      if (child.return === null || child.return === fiber) return;
      child = child.return;
    }
    child.sibling.return = child.return;
    child = child.sibling;
  }
}
function commitRoot(root, finishedWork) {
  beginCommitCycle();
  commitDeletions(finishedWork);
  commitWork(finishedWork, root.containerNode);
  commitEffects(finishedWork);
  notifyDevToolsOfCommit(root);
}
function commitDeletions(rootFiber) {
  let node = rootFiber;
  while (node !== null) {
    if (node.updateQueue && Array.isArray(node.updateQueue)) {
      for (const item of node.updateQueue) {
        const deletedFiber = item;
        if (deletedFiber.effectTag === 4 /* Deletion */) {
          commitDeletion(deletedFiber);
        }
      }
    }
    if (node.child !== null) {
      node = node.child;
      continue;
    }
    while (node !== null) {
      if (node === rootFiber) {
        node = null;
        break;
      }
      if (node.sibling !== null) {
        node = node.sibling;
        break;
      }
      node = node.return;
    }
  }
}
function commitDeletion(fiber) {
  let parentFiber = fiber.return;
  while (parentFiber !== null) {
    if (parentFiber.tag === 3 /* HostComponent */ || parentFiber.tag === 2 /* HostRoot */) {
      break;
    }
    parentFiber = parentFiber.return;
  }
  const parentDOM = parentFiber?.stateNode;
  if (!parentDOM) return;
  removeHostChildren(fiber, parentDOM);
  runCleanupEffects(fiber);
}
function removeHostChildren(rootFiber, parentDOM) {
  let node = rootFiber;
  while (node !== null) {
    if (node.tag === 3 /* HostComponent */ || node.tag === 4 /* HostText */) {
      if (node.stateNode && parentDOM.contains(node.stateNode)) {
        parentDOM.removeChild(node.stateNode);
      }
    } else if (node.child !== null) {
      node = node.child;
      continue;
    }
    while (node !== null) {
      if (node === rootFiber) {
        node = null;
        break;
      }
      if (node.sibling !== null) {
        node = node.sibling;
        break;
      }
      node = node.return;
    }
  }
}
function commitWork(rootFiber, container) {
  let node = rootFiber;
  while (node !== null) {
    if (node.tag !== 2 /* HostRoot */ && (node.tag === 3 /* HostComponent */ || node.tag === 4 /* HostText */) && node.effectTag & 1 /* Placement */) {
      const parentDOM = getHostParentNode(node, container);
      if (parentDOM && node.stateNode) {
        const before = getHostSibling(node);
        if (before) {
          parentDOM.insertBefore(node.stateNode, before);
        } else {
          parentDOM.appendChild(node.stateNode);
        }
      }
    }
    if (node.child !== null) {
      node = node.child;
      continue;
    }
    while (node !== null) {
      if (node === rootFiber) {
        node = null;
        break;
      }
      if (node.sibling !== null) {
        node = node.sibling;
        break;
      }
      node = node.return;
    }
  }
}
function getHostParentNode(fiber, rootContainer) {
  let parent = fiber.return;
  while (parent !== null) {
    if (parent.tag === 3 /* HostComponent */) {
      return parent.stateNode;
    }
    if (parent.tag === 2 /* HostRoot */) {
      return rootContainer;
    }
    parent = parent.return;
  }
  return null;
}
function getHostSibling(fiber) {
  let node = fiber;
  outer: while (true) {
    while (node.sibling === null) {
      if (node.return === null || isHostParent(node.return)) {
        return null;
      }
      node = node.return;
    }
    node = node.sibling;
    while (node.tag !== 3 /* HostComponent */ && node.tag !== 4 /* HostText */) {
      if (node.effectTag & 1 /* Placement */) {
        continue outer;
      }
      if (node.child === null) {
        continue outer;
      }
      node = node.child;
    }
    if (!(node.effectTag & 1 /* Placement */)) {
      return node.stateNode;
    }
  }
}
function isHostParent(fiber) {
  return fiber.tag === 3 /* HostComponent */ || fiber.tag === 2 /* HostRoot */;
}
function commitEffects(rootFiber) {
  let node = rootFiber;
  while (node !== null) {
    if (node.ref && node.stateNode) {
      if (typeof node.ref === "function") {
        node.ref(node.stateNode);
      } else if (typeof node.ref === "object") {
        node.ref.current = node.stateNode;
      }
    }
    if (node.tag === 0 /* FunctionComponent */ || node.tag === 8 /* ForwardRef */ || node.tag === 9 /* MemoComponent */) {
      const effectList = node.dependencies;
      if (effectList) {
        const effName = (typeof node.type === "function" ? getComponentName(node.type) || node.type.name : "") || "Anonymous";
        trackEffect(node, effName);
        runEffects(effectList);
      }
    }
    if (node.tag === 1 /* ClassComponent */ && node.stateNode) {
      const instance = node.stateNode;
      if (node.alternate === null) {
        instance.componentDidMount?.();
      } else {
        const prevProps = node.alternate.memoizedProps || {};
        const prevState = node.alternate.memoizedState;
        instance.componentDidUpdate?.(prevProps, prevState);
      }
    }
    if (node.child !== null) {
      node = node.child;
      continue;
    }
    while (node !== null) {
      if (node === rootFiber) {
        node = null;
        break;
      }
      if (node.sibling !== null) {
        node = node.sibling;
        break;
      }
      node = node.return;
    }
  }
}
function runEffects(effect) {
  let current = effect;
  while (current !== null) {
    if (current.tag & 1 /* HasEffect */) {
      if (current.destroy) {
        current.destroy();
      }
      const destroy = current.create();
      current.destroy = typeof destroy === "function" ? destroy : null;
    }
    current = current.next;
  }
}
function runCleanupEffects(rootFiber) {
  let node = rootFiber;
  while (node !== null) {
    if (node.tag === 0 /* FunctionComponent */ || node.tag === 8 /* ForwardRef */) {
      const effectList = node.dependencies;
      if (effectList) {
        let current = effectList;
        while (current !== null) {
          if (current.destroy) {
            current.destroy();
          }
          current = current.next;
        }
      }
    }
    if (node.tag === 1 /* ClassComponent */ && node.stateNode) {
      node.stateNode.componentWillUnmount?.();
    }
    if (node.child !== null) {
      node = node.child;
      continue;
    }
    while (node !== null) {
      if (node === rootFiber) {
        node = null;
        break;
      }
      if (node.sibling !== null) {
        node = node.sibling;
        break;
      }
      node = node.return;
    }
  }
}
var EVENT_RE = /^on[A-Z]/;
function updateDOMProperties(dom, prevProps, nextProps) {
  for (const key in prevProps) {
    if (key === "children" || key === "key" || key === "ref") continue;
    if (!(key in nextProps)) {
      if (EVENT_RE.test(key)) {
        const eventName = key.slice(2).toLowerCase();
        dom.removeEventListener(eventName, prevProps[key]);
      } else if (key === "style") {
        dom.removeAttribute("style");
      } else if (key === "className") {
        dom.removeAttribute("class");
      } else if (key === "htmlFor") {
        dom.removeAttribute("for");
      } else if (key === "dangerouslySetInnerHTML") {
        dom.innerHTML = "";
      } else {
        dom.removeAttribute(key);
      }
    }
  }
  for (const key in nextProps) {
    if (key === "children" || key === "key" || key === "ref") continue;
    const value = nextProps[key];
    if (EVENT_RE.test(key)) {
      const eventName = key.slice(2).toLowerCase();
      if (prevProps[key] !== value) {
        if (prevProps[key]) {
          dom.removeEventListener(eventName, prevProps[key]);
        }
        if (value) {
          dom.addEventListener(eventName, value);
        }
      }
    } else if (key === "style") {
      if (typeof value === "object" && value !== null) {
        const style = value;
        for (const prop in style) {
          dom.style[prop] = style[prop] ?? "";
        }
      }
    } else if (key === "className") {
      dom.setAttribute("class", String(value));
    } else if (key === "htmlFor") {
      dom.setAttribute("for", String(value));
    } else if (key === "dangerouslySetInnerHTML") {
      const html = value.__html;
      dom.innerHTML = html;
    } else if (key === "value" && (dom.tagName === "INPUT" || dom.tagName === "TEXTAREA" || dom.tagName === "SELECT")) {
      dom.value = String(value ?? "");
    } else if (key === "checked" && dom.tagName === "INPUT") {
      dom.checked = Boolean(value);
    } else if (typeof value === "boolean") {
      if (value) {
        dom.setAttribute(key, "");
      } else {
        dom.removeAttribute(key);
      }
    } else if (value != null) {
      if (isCustomElement(dom) && typeof value !== "string" && key in dom) {
        dom[key] = value;
      } else {
        dom.setAttribute(key, String(value));
      }
    } else {
      dom.removeAttribute(key);
    }
  }
}

// src/dom/create-root.ts
function createRoot(container, _options) {
  if (!container || !(container instanceof Element) && !(container instanceof DocumentFragment)) {
    throw new Error("createRoot: container must be a DOM element or DocumentFragment");
  }
  const fiberRoot = createFiberRoot(container);
  fiberRoots.set(container, fiberRoot);
  let isMounted = false;
  return {
    render(children) {
      isMounted = true;
      performSyncWork(fiberRoot, children);
    },
    unmount() {
      if (!isMounted) return;
      isMounted = false;
      performSyncWork(fiberRoot, null);
      fiberRoots.delete(container);
    }
  };
}
function hydrateRoot(container, initialChildren, _options) {
  if (!container) {
    throw new Error("hydrateRoot: container must be a DOM element");
  }
  const elem = container;
  const fiberRoot = createFiberRoot(elem);
  fiberRoot.isHydrating = true;
  fiberRoots.set(elem, fiberRoot);
  let isMounted = false;
  const root = {
    render(children) {
      isMounted = true;
      performSyncWork(fiberRoot, children);
    },
    unmount() {
      if (!isMounted) return;
      isMounted = false;
      performSyncWork(fiberRoot, null);
      fiberRoots.delete(elem);
    }
  };
  root.render(initialChildren);
  return root;
}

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
function flushSync(fn) {
  enterFlushSyncContext();
  try {
    const result = fn();
    flushPendingTasks();
    return result;
  } finally {
    exitFlushSyncContext();
  }
}

// src/dom/legacy.ts
var containerRootMap = /* @__PURE__ */ new WeakMap();
function render(element, container, callback) {
  let root = containerRootMap.get(container);
  if (!root) {
    root = createRoot(container);
    containerRootMap.set(container, root);
  }
  root.render(element);
  if (callback) {
    Promise.resolve().then(callback);
  }
}
function hydrate(element, container, callback) {
  const root = hydrateRoot(container, element);
  containerRootMap.set(container, root);
  if (callback) {
    Promise.resolve().then(callback);
  }
}
function unmountComponentAtNode(container) {
  const root = containerRootMap.get(container);
  if (root) {
    root.unmount();
    containerRootMap.delete(container);
    return true;
  }
  return false;
}


;

function Nav() {
  return createElement(
    "nav",
    { className: "nav" },
    createElement(
      "div",
      { className: "nav-inner" },
      createElement(
        Link,
        { to: "/", className: "nav-brand" },
        createElement("span", { className: "nav-logo" }, "\u2699"),
        "Test App",
      ),
      createElement(
        "div",
        { className: "nav-links" },
        createElement(
          Link,
          { to: "/", exact: true, activeClassName: "active" },
          "Home",
        ),
        createElement(
          Link,
          { to: "/gallery", activeClassName: "active" },
          "Gallery",
        ),
        createElement(
          Link,
          { to: "/counter", activeClassName: "active" },
          "Counter",
        ),
        createElement(Link, { to: "/data", activeClassName: "active" }, "Data"),
      ),
    ),
  );
}

;

function Footer() {
  return createElement(
    "footer",
    { className: "footer" },
    createElement(
      "div",
      { className: "footer-inner" },
      createElement("span", null, "E2E Test App v1.0.0"),
      createElement("span", null, " \u2022 "),
      createElement("span", null, "Built with SpecifyJS + Steamroller"),
    ),
  );
}

;

function Home() {
  useHead({
    title: "Home \u2014 SpecifyJS Test App",
    description: "E2E test application for Steamroller bundler validation.",
  });

  return createElement(
    "div",
    null,
    createElement(
      "section",
      { className: "hero" },
      createElement("h1", null, "SpecifyJS Test App"),
      createElement(
        "p",
        { className: "hero-subtitle" },
        "An end-to-end test application that exercises SpecifyJS components, ",
        "state management, routing, CSS theming, and data imports.",
      ),
      createElement(
        "div",
        { className: "hero-badges" },
        createElement("span", { className: "badge" }, "SpecifyJS"),
        createElement(
          "span",
          { className: "badge badge-primary" },
          "Steamroller",
        ),
        createElement("span", { className: "badge" }, "E2E Tests"),
      ),
    ),
    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Test Coverage"),
      createElement(
        "div",
        { className: "feature-grid" },
        featureCard(
          "Routing",
          "Hash-based routing with 4 pages, active link highlighting, and direct URL access.",
        ),
        featureCard(
          "Components",
          "Gallery page showcases buttons, cards, tables, code blocks, lists, and badges.",
        ),
        featureCard(
          "State",
          "Counter page demonstrates useState, event handlers, and re-rendering.",
        ),
        featureCard(
          "Data",
          "Data page imports JSON, validates build-time constants, and shows environment info.",
        ),
        featureCard(
          "CSS Theming",
          "Light and dark mode via prefers-color-scheme with CSS custom properties.",
        ),
        featureCard(
          "SEO",
          "sitemap.xml, robots.txt, JSON-LD, noscript fallback, and meta tags.",
        ),
      ),
    ),
  );
}

function featureCard(
  title,
  description,
) {
  return createElement(
    "div",
    { className: "feature-card" },
    createElement("h3", null, title),
    createElement("p", null, description),
  );
}

;

function Gallery() {
  useHead({
    title: "Component Gallery \u2014 SpecifyJS Test App",
    description: "Showcase of all UI components used in the test application.",
  });

  return createElement(
    "div",
    null,
    createElement("h1", null, "Component Gallery"),
    createElement(
      "p",
      { className: "page-subtitle" },
      "Every component rendered here must appear identically before and after Steamroller processing.",
    ),

    // Buttons
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-buttons" },
      createElement("h2", null, "Buttons"),
      createElement(
        "div",
        { className: "gallery-row" },
        createElement("button", { className: "btn btn-primary" }, "Primary"),
        createElement(
          "button",
          { className: "btn btn-secondary" },
          "Secondary",
        ),
        createElement(
          "button",
          { className: "btn", disabled: true },
          "Disabled",
        ),
      ),
    ),

    // Cards
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-cards" },
      createElement("h2", null, "Cards"),
      createElement(
        "div",
        { className: "feature-grid" },
        createElement(
          "div",
          { className: "feature-card" },
          createElement("h3", null, "Card Title"),
          createElement(
            "p",
            null,
            "Card body text with some content to verify rendering.",
          ),
        ),
        createElement(
          "div",
          { className: "feature-card" },
          createElement("h3", null, "Another Card"),
          createElement(
            "p",
            null,
            "Second card to verify grid layout works correctly.",
          ),
        ),
        createElement(
          "div",
          { className: "feature-card" },
          createElement("h3", null, "Third Card"),
          createElement(
            "p",
            null,
            "Third card to test 3-column responsive grid.",
          ),
        ),
      ),
    ),

    // Table
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-table" },
      createElement("h2", null, "Table"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Feature"),
            createElement("th", null, "Status"),
            createElement("th", null, "Notes"),
          ),
        ),
        createElement(
          "tbody",
          null,
          tableRow("Routing", "Working", "Hash-based with 4 routes"),
          tableRow("State", "Working", "useState with re-render"),
          tableRow("CSS", "Working", "Light + dark themes"),
          tableRow("Data", "Working", "JSON imports, env vars"),
          tableRow("SEO", "Working", "sitemap, robots, JSON-LD"),
        ),
      ),
    ),

    // Code block
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-code" },
      createElement("h2", null, "Code Block"),
      createElement(
        "pre",
        null,
        createElement(
          "code",
          null,
          'import { rollup } from "@asymmetric-effort/steamroller";\n\n' +
            "const bundle = await rollup({\n" +
            '  input: "src/main.ts",\n' +
            "  strict: true,\n" +
            "});\n\n" +
            'await bundle.write({ dir: "dist", format: "es" });',
        ),
      ),
    ),

    // List
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-list" },
      createElement("h2", null, "Feature List"),
      createElement(
        "ul",
        { className: "feature-list" },
        createElement("li", null, "TypeScript-only input"),
        createElement("li", null, "Zstd single-stream delivery"),
        createElement("li", null, "Safety guards and strict mode"),
        createElement("li", null, "Statement-level tree-shaking"),
        createElement("li", null, "Load planner with priority hints"),
      ),
    ),

    // Badges
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-badges" },
      createElement("h2", null, "Badges"),
      createElement(
        "div",
        { className: "hero-badges" },
        createElement("span", { className: "badge" }, "Default"),
        createElement("span", { className: "badge badge-primary" }, "Primary"),
        createElement("span", { className: "badge badge-success" }, "Success"),
        createElement("span", { className: "badge badge-warning" }, "Warning"),
        createElement("span", { className: "badge badge-danger" }, "Danger"),
      ),
    ),
  );
}

function tableRow(
  feature,
  status,
  notes,
) {
  return createElement(
    "tr",
    null,
    createElement("td", null, feature),
    createElement("td", null, status),
    createElement("td", null, notes),
  );
}

;

function Counter() {
  useHead({
    title: "Counter \u2014 SpecifyJS Test App",
    description: "Stateful counter demonstrating useState and event handling.",
  });

  const [count, setCount] = useState(0);
  const [history, setHistory] = useState          ([]);

  useEffect(() => {
    setHistory((prev) => [...prev, `Count changed to ${count}`]);
  }, [count]);

  const increment = () => setCount((c) => c + 1);
  const decrement = () => setCount((c) => c - 1);
  const reset = () => setCount(0);

  return createElement(
    "div",
    null,
    createElement("h1", null, "Counter"),
    createElement(
      "p",
      { className: "page-subtitle" },
      "Tests stateful components: useState, event handlers, re-rendering, and useEffect.",
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Interactive Counter"),
      createElement(
        "div",
        { className: "counter-display", "data-testid": "counter-value" },
        String(count),
      ),
      createElement(
        "div",
        { className: "counter-controls" },
        createElement(
          "button",
          {
            className: "btn btn-primary",
            onClick: decrement,
            "data-testid": "btn-decrement",
          },
          "\u2212",
        ),
        createElement(
          "button",
          {
            className: "btn btn-secondary",
            onClick: reset,
            "data-testid": "btn-reset",
          },
          "Reset",
        ),
        createElement(
          "button",
          {
            className: "btn btn-primary",
            onClick: increment,
            "data-testid": "btn-increment",
          },
          "+",
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Effect Log"),
      createElement(
        "ul",
        { className: "feature-list", "data-testid": "effect-log" },
        ...history
          .slice(-5)
          .map((entry, i) =>
            createElement("li", { key: String(i) }, entry),
          ),
      ),
    ),
  );
}

;
;

function DataPage() {
  useHead({
    title: "Data \u2014 SpecifyJS Test App",
    description:
      "Tests data imports, environment variables, and build-time constants.",
  });

  const mode = import.meta.env?.MODE ?? "unknown";
  const isProd = import.meta.env?.PROD ?? false;

  return createElement(
    "div",
    null,
    createElement("h1", null, "Data & Environment"),
    createElement(
      "p",
      { className: "page-subtitle" },
      "Tests JSON imports, build-time constants, and environment variable injection.",
    ),

    // JSON import
    createElement(
      "section",
      { className: "section", "data-testid": "json-import" },
      createElement("h2", null, "JSON Import"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Key"),
            createElement("th", null, "Value"),
          ),
        ),
        createElement(
          "tbody",
          null,
          dataRow(
            "name",
            (appConfig).name,
          ),
          dataRow(
            "version",
            (appConfig).version,
          ),
          dataRow(
            "features count",
            String(
              ((appConfig).features)
                ?.length ?? 0,
            ),
          ),
        ),
      ),
    ),

    // Environment variables
    createElement(
      "section",
      { className: "section", "data-testid": "env-vars" },
      createElement("h2", null, "Environment Variables"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Variable"),
            createElement("th", null, "Value"),
          ),
        ),
        createElement(
          "tbody",
          null,
          dataRow("import.meta.env.MODE", mode),
          dataRow("import.meta.env.PROD", String(isProd)),
        ),
      ),
    ),
  );
}

function dataRow(key, value) {
  return createElement(
    "tr",
    null,
    createElement("td", null, createElement("code", null, key)),
    createElement(
      "td",
      { "data-testid": `data-${key.replace(/[.\s]/g, "-")}` },
      value,
    ),
  );
}

;
;
;
;
;
;
;

function App() {
  return createElement(
    "div",
    null,
    createElement(Nav, null),
    createElement(
      "main",
      { className: "main" },
      createElement(
        Router,
        null,
        createElement(Route, { path: "/", component: Home, exact: true }),
        createElement(Route, {
          path: "/gallery",
          component: Gallery,
          exact: true,
        }),
        createElement(Route, {
          path: "/counter",
          component: Counter,
          exact: true,
        }),
        createElement(Route, {
          path: "/data",
          component: DataPage,
          exact: true,
        }),
      ),
    ),
    createElement(Footer, null),
  );
}

;
;
;
;

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(createElement(App, null));
}