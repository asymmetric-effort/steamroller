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
;
;
;

};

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
        createElement(Route, { path: "/", component      , exact: true }),
        createElement(Route, {
          path: "/gallery",
          component         ,
          exact: true,
        }),
        createElement(Route, {
          path: "/counter",
          component         ,
          exact: true,
        }),
        createElement(Route, {
          path: "/data",
          component          ,
          exact: true,
        }),
      ),
    ),
    createElement(Footer, null),
  );
}

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */
;
;
;
;
;
;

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
function subscribe(callback) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
function getSnapshot() {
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


};

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */

// src/core/lanes.ts
var SyncLane = (
  /* .............. */
  1
);

);
var DefaultLane = (
  /* ........... */
  4
);
var TransitionLane1 = (
  /* ....... */
  8
);

);
var RetryLane = (
  /* ............. */
  32
);
;
function mergeLanes(a, b) {
  return a | b;
}
var nextTransitionLane = TransitionLane1;


// src/core/transitions.ts
var currentUpdateLane = DefaultLane;
var isTransitionPending = false;
;
;
function requestUpdateLane() {
  if (isFlushSyncContext) {
    return SyncLane;
  }
  return currentUpdateLane;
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
;
;
;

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
;
var isBatchingUpdates = false;
;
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

function scheduleMicrotask(fn) {
  if (typeof queueMicrotask === "function") {
    queueMicrotask(fn);
  } else {
    Promise.resolve().then(fn);
  }
}


};

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */
;

// src/core/is-valid-element.ts
function isValidElement(object) {
  return typeof object === "object" && object !== null && object.$$typeof === SPEC_ELEMENT_TYPE;
}


};

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */
;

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


};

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


};

/* (c) 2025-2026 Asymmetric Effort, LLC. MIT LICENSE */
;
;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);


};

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
import appConfig from "../data/config.json";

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