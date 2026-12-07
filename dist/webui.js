var Yu = { exports: {} }, Ke = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Rp;
function $x() {
  if (Rp) return Ke;
  Rp = 1;
  var c = Symbol.for("react.transitional.element"), r = Symbol.for("react.portal"), d = Symbol.for("react.fragment"), u = Symbol.for("react.strict_mode"), p = Symbol.for("react.profiler"), y = Symbol.for("react.consumer"), U = Symbol.for("react.context"), M = Symbol.for("react.forward_ref"), j = Symbol.for("react.suspense"), b = Symbol.for("react.memo"), N = Symbol.for("react.lazy"), v = Symbol.for("react.activity"), S = Symbol.for("react.view_transition"), H = Symbol.iterator;
  function A(z) {
    return z === null || typeof z != "object" ? null : (z = H && z[H] || z["@@iterator"], typeof z == "function" ? z : null);
  }
  var x = {
    isMounted: function() {
      return !1;
    },
    enqueueForceUpdate: function() {
    },
    enqueueReplaceState: function() {
    },
    enqueueSetState: function() {
    }
  }, g = Object.assign, w = {};
  function Q(z, ie, q) {
    this.props = z, this.context = ie, this.refs = w, this.updater = q || x;
  }
  Q.prototype.isReactComponent = {}, Q.prototype.setState = function(z, ie) {
    if (typeof z != "object" && typeof z != "function" && z != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, z, ie, "setState");
  }, Q.prototype.forceUpdate = function(z) {
    this.updater.enqueueForceUpdate(this, z, "forceUpdate");
  };
  function G() {
  }
  G.prototype = Q.prototype;
  function O(z, ie, q) {
    this.props = z, this.context = ie, this.refs = w, this.updater = q || x;
  }
  var P = O.prototype = new G();
  P.constructor = O, g(P, Q.prototype), P.isPureReactComponent = !0;
  var ae = Array.isArray;
  function _() {
  }
  var ee = { H: null, A: null, T: null, S: null }, ge = Object.prototype.hasOwnProperty;
  function xe(z, ie, q) {
    var Z = q.ref;
    return {
      $$typeof: c,
      type: z,
      key: ie,
      ref: Z !== void 0 ? Z : null,
      props: q
    };
  }
  function ze(z, ie) {
    return xe(z.type, ie, z.props);
  }
  function ne(z) {
    return typeof z == "object" && z !== null && z.$$typeof === c;
  }
  function le(z) {
    var ie = { "=": "=0", ":": "=2" };
    return "$" + z.replace(/[=:]/g, function(q) {
      return ie[q];
    });
  }
  var J = /\/+/g;
  function Y(z, ie) {
    return typeof z == "object" && z !== null && z.key != null ? le("" + z.key) : ie.toString(36);
  }
  function h(z) {
    switch (z.status) {
      case "fulfilled":
        return z.value;
      case "rejected":
        throw z.reason;
      default:
        switch (typeof z.status == "string" ? z.then(_, _) : (z.status = "pending", z.then(
          function(ie) {
            z.status === "pending" && (z.status = "fulfilled", z.value = ie);
          },
          function(ie) {
            z.status === "pending" && (z.status = "rejected", z.reason = ie);
          }
        )), z.status) {
          case "fulfilled":
            return z.value;
          case "rejected":
            throw z.reason;
        }
    }
    throw z;
  }
  function $(z, ie, q, Z, ke) {
    var Be = typeof z;
    (Be === "undefined" || Be === "boolean") && (z = null);
    var Oe = !1;
    if (z === null) Oe = !0;
    else
      switch (Be) {
        case "bigint":
        case "string":
        case "number":
          Oe = !0;
          break;
        case "object":
          switch (z.$$typeof) {
            case c:
            case r:
              Oe = !0;
              break;
            case N:
              return Oe = z._init, $(
                Oe(z._payload),
                ie,
                q,
                Z,
                ke
              );
          }
      }
    if (Oe)
      return ke = ke(z), Oe = Z === "" ? "." + Y(z, 0) : Z, ae(ke) ? (q = "", Oe != null && (q = Oe.replace(J, "$&/") + "/"), $(ke, ie, q, "", function(Qe) {
        return Qe;
      })) : ke != null && (ne(ke) && (ke = ze(
        ke,
        q + (ke.key == null || z && z.key === ke.key ? "" : ("" + ke.key).replace(
          J,
          "$&/"
        ) + "/") + Oe
      )), ie.push(ke)), 1;
    Oe = 0;
    var oe = Z === "" ? "." : Z + ":";
    if (ae(z))
      for (var we = 0; we < z.length; we++)
        Z = z[we], Be = oe + Y(Z, we), Oe += $(
          Z,
          ie,
          q,
          Be,
          ke
        );
    else if (we = A(z), typeof we == "function")
      for (z = we.call(z), we = 0; !(Z = z.next()).done; )
        Z = Z.value, Be = oe + Y(Z, we++), Oe += $(
          Z,
          ie,
          q,
          Be,
          ke
        );
    else if (Be === "object") {
      if (typeof z.then == "function")
        return $(
          h(z),
          ie,
          q,
          Z,
          ke
        );
      throw ie = String(z), Error(
        "Objects are not valid as a React child (found: " + (ie === "[object Object]" ? "object with keys {" + Object.keys(z).join(", ") + "}" : ie) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return Oe;
  }
  function R(z, ie, q) {
    if (z == null) return z;
    var Z = [], ke = 0;
    return $(z, Z, "", "", function(Be) {
      return ie.call(q, Be, ke++);
    }), Z;
  }
  function ce(z) {
    if (z._status === -1) {
      var ie = z._result, q = ie();
      q.then(
        function(Z) {
          (z._status === 0 || z._status === -1) && (z._status = 1, z._result = Z, q.status === void 0 && (q.status = "fulfilled", q.value = Z));
        },
        function(Z) {
          (z._status === 0 || z._status === -1) && (z._status = 2, z._result = Z, q.status === void 0 && (q.status = "rejected", q.reason = Z));
        }
      ), z._status === -1 && (z._status = 0, z._result = q);
    }
    if (z._status === 1) return z._result.default;
    throw z._result;
  }
  var W = typeof reportError == "function" ? reportError : function(z) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var ie = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof z == "object" && z !== null && typeof z.message == "string" ? String(z.message) : String(z),
        error: z
      });
      if (!window.dispatchEvent(ie)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", z);
      return;
    }
    console.error(z);
  };
  function je(z) {
    var ie = ee.T, q = {};
    q.types = ie !== null ? ie.types : null, ee.T = q;
    try {
      var Z = z(), ke = ee.S;
      ke !== null && ke(q, Z), typeof Z == "object" && Z !== null && typeof Z.then == "function" && Z.then(_, W);
    } catch (Be) {
      W(Be);
    } finally {
      ie !== null && q.types !== null && (ie.types = q.types), ee.T = ie;
    }
  }
  function Ce(z) {
    var ie = ee.T;
    if (ie !== null) {
      var q = ie.types;
      q === null ? ie.types = [z] : q.indexOf(z) === -1 && q.push(z);
    } else je(Ce.bind(null, z));
  }
  var Se = {
    map: R,
    forEach: function(z, ie, q) {
      R(
        z,
        function() {
          ie.apply(this, arguments);
        },
        q
      );
    },
    count: function(z) {
      var ie = 0;
      return R(z, function() {
        ie++;
      }), ie;
    },
    toArray: function(z) {
      return R(z, function(ie) {
        return ie;
      }) || [];
    },
    only: function(z) {
      if (!ne(z))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return z;
    }
  };
  return Ke.Activity = v, Ke.Children = Se, Ke.Component = Q, Ke.Fragment = d, Ke.Profiler = p, Ke.PureComponent = O, Ke.StrictMode = u, Ke.Suspense = j, Ke.ViewTransition = S, Ke.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = ee, Ke.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(z) {
      return ee.H.useMemoCache(z);
    }
  }, Ke.addTransitionType = Ce, Ke.cache = function(z) {
    return function() {
      return z.apply(null, arguments);
    };
  }, Ke.cacheSignal = function() {
    return null;
  }, Ke.cloneElement = function(z, ie, q) {
    if (z == null)
      throw Error(
        "The argument must be a React element, but you passed " + z + "."
      );
    var Z = g({}, z.props), ke = z.key;
    if (ie != null)
      for (Be in ie.key !== void 0 && (ke = "" + ie.key), ie)
        !ge.call(ie, Be) || Be === "key" || Be === "__self" || Be === "__source" || Be === "ref" && ie.ref === void 0 || (Z[Be] = ie[Be]);
    var Be = arguments.length - 2;
    if (Be === 1) Z.children = q;
    else if (1 < Be) {
      for (var Oe = Array(Be), oe = 0; oe < Be; oe++)
        Oe[oe] = arguments[oe + 2];
      Z.children = Oe;
    }
    return xe(z.type, ke, Z);
  }, Ke.createContext = function(z) {
    return z = {
      $$typeof: U,
      _currentValue: z,
      _currentValue2: z,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, z.Provider = z, z.Consumer = {
      $$typeof: y,
      _context: z
    }, z;
  }, Ke.createElement = function(z, ie, q) {
    var Z, ke = {}, Be = null;
    if (ie != null)
      for (Z in ie.key !== void 0 && (Be = "" + ie.key), ie)
        ge.call(ie, Z) && Z !== "key" && Z !== "__self" && Z !== "__source" && (ke[Z] = ie[Z]);
    var Oe = arguments.length - 2;
    if (Oe === 1) ke.children = q;
    else if (1 < Oe) {
      for (var oe = Array(Oe), we = 0; we < Oe; we++)
        oe[we] = arguments[we + 2];
      ke.children = oe;
    }
    if (z && z.defaultProps)
      for (Z in Oe = z.defaultProps, Oe)
        ke[Z] === void 0 && (ke[Z] = Oe[Z]);
    return xe(z, Be, ke);
  }, Ke.createRef = function() {
    return { current: null };
  }, Ke.forwardRef = function(z) {
    return { $$typeof: M, render: z };
  }, Ke.isValidElement = ne, Ke.lazy = function(z) {
    return {
      $$typeof: N,
      _payload: { _status: -1, _result: z },
      _init: ce
    };
  }, Ke.memo = function(z, ie) {
    return {
      $$typeof: b,
      type: z,
      compare: ie === void 0 ? null : ie
    };
  }, Ke.startTransition = je, Ke.unstable_useCacheRefresh = function() {
    return ee.H.useCacheRefresh();
  }, Ke.use = function(z) {
    return ee.H.use(z);
  }, Ke.useActionState = function(z, ie, q) {
    return ee.H.useActionState(z, ie, q);
  }, Ke.useCallback = function(z, ie) {
    return ee.H.useCallback(z, ie);
  }, Ke.useContext = function(z) {
    return ee.H.useContext(z);
  }, Ke.useDebugValue = function() {
  }, Ke.useDeferredValue = function(z, ie) {
    return ee.H.useDeferredValue(z, ie);
  }, Ke.useEffect = function(z, ie) {
    return ee.H.useEffect(z, ie);
  }, Ke.useEffectEvent = function(z) {
    return ee.H.useEffectEvent(z);
  }, Ke.useId = function() {
    return ee.H.useId();
  }, Ke.useImperativeHandle = function(z, ie, q) {
    return ee.H.useImperativeHandle(z, ie, q);
  }, Ke.useInsertionEffect = function(z, ie) {
    return ee.H.useInsertionEffect(z, ie);
  }, Ke.useLayoutEffect = function(z, ie) {
    return ee.H.useLayoutEffect(z, ie);
  }, Ke.useMemo = function(z, ie) {
    return ee.H.useMemo(z, ie);
  }, Ke.useOptimistic = function(z, ie) {
    return ee.H.useOptimistic(z, ie);
  }, Ke.useReducer = function(z, ie, q) {
    return ee.H.useReducer(z, ie, q);
  }, Ke.useRef = function(z) {
    return ee.H.useRef(z);
  }, Ke.useState = function(z) {
    return ee.H.useState(z);
  }, Ke.useSyncExternalStore = function(z, ie, q) {
    return ee.H.useSyncExternalStore(
      z,
      ie,
      q
    );
  }, Ke.useTransition = function() {
    return ee.H.useTransition();
  }, Ke.version = "19.3.1", Ke;
}
var Up;
function od() {
  return Up || (Up = 1, Yu.exports = $x()), Yu.exports;
}
var f = od(), Gu = { exports: {} }, vi = {}, Qu = { exports: {} }, Vu = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var qp;
function Yx() {
  return qp || (qp = 1, (function(c) {
    function r(h, $) {
      var R = h.length;
      h.push($);
      e: for (; 0 < R; ) {
        var ce = R - 1 >>> 1, W = h[ce];
        if (0 < p(W, $))
          h[ce] = $, h[R] = W, R = ce;
        else break e;
      }
    }
    function d(h) {
      return h.length === 0 ? null : h[0];
    }
    function u(h) {
      if (h.length === 0) return null;
      var $ = h[0], R = h.pop();
      if (R !== $) {
        h[0] = R;
        e: for (var ce = 0, W = h.length, je = W >>> 1; ce < je; ) {
          var Ce = 2 * (ce + 1) - 1, Se = h[Ce], z = Ce + 1, ie = h[z];
          if (0 > p(Se, R))
            z < W && 0 > p(ie, Se) ? (h[ce] = ie, h[z] = R, ce = z) : (h[ce] = Se, h[Ce] = R, ce = Ce);
          else if (z < W && 0 > p(ie, R))
            h[ce] = ie, h[z] = R, ce = z;
          else break e;
        }
      }
      return $;
    }
    function p(h, $) {
      var R = h.sortIndex - $.sortIndex;
      return R !== 0 ? R : h.id - $.id;
    }
    if (c.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
      var y = performance;
      c.unstable_now = function() {
        return y.now();
      };
    } else {
      var U = Date, M = U.now();
      c.unstable_now = function() {
        return U.now() - M;
      };
    }
    var j = [], b = [], N = 1, v = null, S = 3, H = !1, A = !1, x = !1, g = !1, w = typeof setTimeout == "function" ? setTimeout : null, Q = typeof clearTimeout == "function" ? clearTimeout : null, G = typeof setImmediate < "u" ? setImmediate : null;
    function O(h) {
      for (var $ = d(b); $ !== null; ) {
        if ($.callback === null) u(b);
        else if ($.startTime <= h)
          u(b), $.sortIndex = $.expirationTime, r(j, $);
        else break;
        $ = d(b);
      }
    }
    function P(h) {
      if (x = !1, O(h), !A)
        if (d(j) !== null)
          A = !0, ae || (ae = !0, ne());
        else {
          var $ = d(b);
          $ !== null && Y(P, $.startTime - h);
        }
    }
    var ae = !1, _ = -1, ee = 5, ge = -1;
    function xe() {
      return g ? !0 : !(c.unstable_now() - ge < ee);
    }
    function ze() {
      if (g = !1, ae) {
        var h = c.unstable_now();
        ge = h;
        var $ = !0;
        try {
          e: {
            A = !1, x && (x = !1, Q(_), _ = -1), H = !0;
            var R = S;
            try {
              t: {
                for (O(h), v = d(j); v !== null && !(v.expirationTime > h && xe()); ) {
                  var ce = v.callback;
                  if (typeof ce == "function") {
                    v.callback = null, S = v.priorityLevel;
                    var W = ce(
                      v.expirationTime <= h
                    );
                    if (h = c.unstable_now(), typeof W == "function") {
                      v.callback = W, O(h), $ = !0;
                      break t;
                    }
                    v === d(j) && u(j), O(h);
                  } else u(j);
                  v = d(j);
                }
                if (v !== null) $ = !0;
                else {
                  var je = d(b);
                  je !== null && Y(
                    P,
                    je.startTime - h
                  ), $ = !1;
                }
              }
              break e;
            } finally {
              v = null, S = R, H = !1;
            }
            $ = void 0;
          }
        } finally {
          $ ? ne() : ae = !1;
        }
      }
    }
    var ne;
    if (typeof G == "function")
      ne = function() {
        G(ze);
      };
    else if (typeof MessageChannel < "u") {
      var le = new MessageChannel(), J = le.port2;
      le.port1.onmessage = ze, ne = function() {
        J.postMessage(null);
      };
    } else
      ne = function() {
        w(ze, 0);
      };
    function Y(h, $) {
      _ = w(function() {
        h(c.unstable_now());
      }, $);
    }
    c.unstable_IdlePriority = 5, c.unstable_ImmediatePriority = 1, c.unstable_LowPriority = 4, c.unstable_NormalPriority = 3, c.unstable_Profiling = null, c.unstable_UserBlockingPriority = 2, c.unstable_cancelCallback = function(h) {
      h.callback = null;
    }, c.unstable_forceFrameRate = function(h) {
      0 > h || 125 < h ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : ee = 0 < h ? Math.floor(1e3 / h) : 5;
    }, c.unstable_getCurrentPriorityLevel = function() {
      return S;
    }, c.unstable_next = function(h) {
      switch (S) {
        case 1:
        case 2:
        case 3:
          var $ = 3;
          break;
        default:
          $ = S;
      }
      var R = S;
      S = $;
      try {
        return h();
      } finally {
        S = R;
      }
    }, c.unstable_requestPaint = function() {
      g = !0;
    }, c.unstable_runWithPriority = function(h, $) {
      switch (h) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          h = 3;
      }
      var R = S;
      S = h;
      try {
        return $();
      } finally {
        S = R;
      }
    }, c.unstable_scheduleCallback = function(h, $, R) {
      var ce = c.unstable_now();
      switch (typeof R == "object" && R !== null ? (R = R.delay, R = typeof R == "number" && 0 < R ? ce + R : ce) : R = ce, h) {
        case 1:
          var W = -1;
          break;
        case 2:
          W = 250;
          break;
        case 5:
          W = 1073741823;
          break;
        case 4:
          W = 1e4;
          break;
        default:
          W = 5e3;
      }
      return W = R + W, h = {
        id: N++,
        callback: $,
        priorityLevel: h,
        startTime: R,
        expirationTime: W,
        sortIndex: -1
      }, R > ce ? (h.sortIndex = R, r(b, h), d(j) === null && h === d(b) && (x ? (Q(_), _ = -1) : x = !0, Y(P, R - ce))) : (h.sortIndex = W, r(j, h), A || H || (A = !0, ae || (ae = !0, ne()))), h;
    }, c.unstable_shouldYield = xe, c.unstable_wrapCallback = function(h) {
      var $ = S;
      return function() {
        var R = S;
        S = $;
        try {
          return h.apply(this, arguments);
        } finally {
          S = R;
        }
      };
    };
  })(Vu)), Vu;
}
var Lp;
function Gx() {
  return Lp || (Lp = 1, Qu.exports = Yx()), Qu.exports;
}
var Iu = { exports: {} }, la = {};
/**
 * @license React
 * react-dom.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Bp;
function Qx() {
  if (Bp) return la;
  Bp = 1;
  var c = od();
  function r(N) {
    var v = "https://react.dev/errors/" + N;
    if (1 < arguments.length) {
      v += "?args[]=" + encodeURIComponent(arguments[1]);
      for (var S = 2; S < arguments.length; S++)
        v += "&args[]=" + encodeURIComponent(arguments[S]);
    }
    return "Minified React error #" + N + "; visit " + v + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
  }
  function d() {
  }
  var u = {
    d: {
      f: d,
      r: function() {
        throw Error(r(522));
      },
      D: d,
      C: d,
      L: d,
      m: d,
      X: d,
      S: d,
      M: d
    },
    p: 0,
    findDOMNode: null
  }, p = Symbol.for("react.portal"), y = Symbol.for("react.recoverable"), U = Symbol.for("react.optimistic_key");
  function M(N, v, S) {
    var H = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
    return {
      $$typeof: p,
      key: H == null ? null : H === U ? U : "" + H,
      children: N,
      containerInfo: v,
      implementation: S
    };
  }
  var j = c.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  function b(N, v) {
    if (N === "font") return "";
    if (typeof v == "string")
      return v === "use-credentials" ? v : "";
  }
  return la.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = u, la.browser = function(N) {
    return { $$typeof: y, _reason: N };
  }, la.createPortal = function(N, v) {
    var S = 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null;
    if (!v || v.nodeType !== 1 && v.nodeType !== 9 && v.nodeType !== 11)
      throw Error(r(299));
    return M(N, v, null, S);
  }, la.flushSync = function(N) {
    var v = j.T, S = u.p;
    try {
      if (j.T = null, u.p = 2, N) return N();
    } finally {
      j.T = v, u.p = S, u.d.f();
    }
  }, la.preconnect = function(N, v) {
    typeof N == "string" && (v ? (v = v.crossOrigin, v = typeof v == "string" ? v === "use-credentials" ? v : "" : void 0) : v = null, u.d.C(N, v));
  }, la.prefetchDNS = function(N) {
    typeof N == "string" && u.d.D(N);
  }, la.preinit = function(N, v) {
    if (typeof N == "string" && v && typeof v.as == "string") {
      var S = v.as, H = b(S, v.crossOrigin), A = typeof v.integrity == "string" ? v.integrity : void 0, x = typeof v.fetchPriority == "string" ? v.fetchPriority : void 0;
      S === "style" ? u.d.S(
        N,
        typeof v.precedence == "string" ? v.precedence : void 0,
        {
          crossOrigin: H,
          integrity: A,
          fetchPriority: x
        }
      ) : S === "script" && u.d.X(N, {
        crossOrigin: H,
        integrity: A,
        fetchPriority: x,
        nonce: typeof v.nonce == "string" ? v.nonce : void 0
      });
    }
  }, la.preinitModule = function(N, v) {
    if (typeof N == "string")
      if (typeof v == "object" && v !== null) {
        if (v.as == null || v.as === "script") {
          var S = b(
            v.as,
            v.crossOrigin
          );
          u.d.M(N, {
            crossOrigin: S,
            integrity: typeof v.integrity == "string" ? v.integrity : void 0,
            nonce: typeof v.nonce == "string" ? v.nonce : void 0,
            fetchPriority: typeof v.fetchPriority == "string" ? v.fetchPriority : void 0
          });
        }
      } else v == null && u.d.M(N);
  }, la.preload = function(N, v) {
    if (typeof N == "string" && typeof v == "object" && v !== null && typeof v.as == "string") {
      var S = v.as, H = b(S, v.crossOrigin);
      u.d.L(N, S, {
        crossOrigin: H,
        integrity: typeof v.integrity == "string" ? v.integrity : void 0,
        nonce: typeof v.nonce == "string" ? v.nonce : void 0,
        type: typeof v.type == "string" ? v.type : void 0,
        fetchPriority: typeof v.fetchPriority == "string" ? v.fetchPriority : void 0,
        referrerPolicy: typeof v.referrerPolicy == "string" ? v.referrerPolicy : void 0,
        imageSrcSet: typeof v.imageSrcSet == "string" ? v.imageSrcSet : void 0,
        imageSizes: typeof v.imageSizes == "string" ? v.imageSizes : void 0,
        media: typeof v.media == "string" ? v.media : void 0
      });
    }
  }, la.preloadModule = function(N, v) {
    if (typeof N == "string")
      if (v) {
        var S = b(v.as, v.crossOrigin);
        u.d.m(N, {
          as: typeof v.as == "string" && v.as !== "script" ? v.as : void 0,
          crossOrigin: S,
          integrity: typeof v.integrity == "string" ? v.integrity : void 0,
          nonce: typeof v.nonce == "string" ? v.nonce : void 0,
          fetchPriority: typeof v.fetchPriority == "string" ? v.fetchPriority : void 0
        });
      } else u.d.m(N);
  }, la.requestFormReset = function(N) {
    u.d.r(N);
  }, la.unstable_batchedUpdates = function(N, v) {
    return N(v);
  }, la.useFormState = function(N, v, S) {
    return j.H.useFormState(N, v, S);
  }, la.useFormStatus = function() {
    return j.H.useHostTransitionStatus();
  }, la.version = "19.3.1", la;
}
var Hp;
function Vx() {
  if (Hp) return Iu.exports;
  Hp = 1;
  function c() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(c);
      } catch (r) {
        console.error(r);
      }
  }
  return c(), Iu.exports = Qx(), Iu.exports;
}
/**
 * @license React
 * react-dom-client.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var $p;
function Ix() {
  if ($p) return vi;
  $p = 1;
  var c = Gx(), r = od(), d = Vx();
  function u(e) {
    var t = "https://react.dev/errors/" + e;
    if (1 < arguments.length) {
      t += "?args[]=" + encodeURIComponent(arguments[1]);
      for (var a = 2; a < arguments.length; a++)
        t += "&args[]=" + encodeURIComponent(arguments[a]);
    }
    return "Minified React error #" + e + "; visit " + t + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
  }
  function p(e) {
    return !(!e || e.nodeType !== 1 && e.nodeType !== 9 && e.nodeType !== 11);
  }
  function y(e) {
    for (var t = e, a = t; a && !a.alternate; )
      t = a, (t.flags & 4098) !== 0 && (e = t.return), a = t.return;
    for (; t.return; ) t = t.return;
    return t.tag === 3 ? e : null;
  }
  function U(e) {
    if (e.tag === 13) {
      var t = e.memoizedState;
      if (t === null && (e = e.alternate, e !== null && (t = e.memoizedState)), t !== null) return t.dehydrated;
    }
    return null;
  }
  function M(e) {
    if (e.tag === 31) {
      var t = e.memoizedState;
      if (t === null && (e = e.alternate, e !== null && (t = e.memoizedState)), t !== null) return t.dehydrated;
    }
    return null;
  }
  function j(e) {
    if (y(e) !== e)
      throw Error(u(188));
  }
  function b(e) {
    var t = e.alternate;
    if (!t) {
      if (t = y(e), t === null) throw Error(u(188));
      return t !== e ? null : e;
    }
    for (var a = e, s = t; ; ) {
      var n = a.return;
      if (n === null) break;
      var i = n.alternate;
      if (i === null) {
        if (s = n.return, s !== null) {
          a = s;
          continue;
        }
        break;
      }
      if (n.child === i.child) {
        for (i = n.child; i; ) {
          if (i === a) return j(n), e;
          if (i === s) return j(n), t;
          i = i.sibling;
        }
        throw Error(u(188));
      }
      if (a.return !== s.return) a = n, s = i;
      else {
        for (var o = !1, m = n.child; m; ) {
          if (m === a) {
            o = !0, a = n, s = i;
            break;
          }
          if (m === s) {
            o = !0, s = n, a = i;
            break;
          }
          m = m.sibling;
        }
        if (!o) {
          for (m = i.child; m; ) {
            if (m === a) {
              o = !0, a = i, s = n;
              break;
            }
            if (m === s) {
              o = !0, s = i, a = n;
              break;
            }
            m = m.sibling;
          }
          if (!o) throw Error(u(189));
        }
      }
      if (a.alternate !== s) throw Error(u(190));
    }
    if (a.tag !== 3) throw Error(u(188));
    return a.stateNode.current === a ? e : t;
  }
  function N(e) {
    var t = e.tag;
    if (t === 5 || t === 26 || t === 27 || t === 6) return e;
    for (e = e.child; e !== null; ) {
      if (t = N(e), t !== null) return t;
      e = e.sibling;
    }
    return null;
  }
  function v(e, t, a, s, n, i) {
    for (; e !== null; ) {
      if ((e.tag === 5 || e.tag === 27 || e.tag === 6) && a(e, s, n, i) || (e.tag !== 22 || e.memoizedState === null) && (t || e.tag !== 5 && e.tag !== 27) && v(
        e.child,
        t,
        a,
        s,
        n,
        i
      ))
        return !0;
      e = e.sibling;
    }
    return !1;
  }
  function S(e) {
    for (e = e.return; e !== null; ) {
      if (e.tag === 3 || e.tag === 5 || e.tag === 27) return e;
      e = e.return;
    }
    return null;
  }
  function H(e) {
    var t = !1;
    for (e = e.return; e !== null && (e.tag === 4 && (t = !0), !(e.tag === 3 || e.tag === 5 || e.tag === 27)); )
      e = e.return;
    return t;
  }
  function A(e) {
    var t = [null, null], a = S(e);
    return a === null || x(
      t,
      e,
      a.child,
      { foundSelf: !1 }
    ), t;
  }
  function x(e, t, a, s) {
    for (; a !== null; ) {
      if (a === t) s.foundSelf = !0;
      else if (a.tag === 5 || a.tag === 27 || a.tag === 6) {
        if (s.foundSelf) return e[1] = a, !0;
        e[0] = a;
      } else if ((a.tag !== 22 || a.memoizedState === null) && x(
        e,
        t,
        a.child,
        s
      ))
        return !0;
      a = a.sibling;
    }
    return !1;
  }
  function g(e) {
    switch (e.tag) {
      case 5:
      case 27:
      case 6:
        return e.stateNode;
      case 3:
        return e.stateNode.containerInfo;
      default:
        throw Error(u(559));
    }
  }
  var w = null, Q = null;
  function G(e, t, a) {
    return e === a ? !0 : e === t ? (w = e, !0) : !1;
  }
  function O(e, t, a) {
    return e === a ? (Q = e, !1) : e === t ? (Q !== null && (w = e), !0) : !1;
  }
  function P(e) {
    if (e === null) return null;
    do
      e = e === null ? null : e.return;
    while (e && e.tag !== 5 && e.tag !== 27 && e.tag !== 3);
    return e || null;
  }
  function ae(e, t, a) {
    for (var s = 0, n = e; n; n = a(n)) s++;
    n = 0;
    for (var i = t; i; i = a(i)) n++;
    for (; 0 < s - n; ) e = a(e), s--;
    for (; 0 < n - s; ) t = a(t), n--;
    for (; s--; ) {
      if (e === t || t !== null && e === t.alternate)
        return e;
      e = a(e), t = a(t);
    }
    return null;
  }
  var _ = Object.assign, ee = Symbol.for("react.element"), ge = Symbol.for("react.transitional.element"), xe = Symbol.for("react.portal"), ze = Symbol.for("react.fragment"), ne = Symbol.for("react.strict_mode"), le = Symbol.for("react.profiler"), J = Symbol.for("react.consumer"), Y = Symbol.for("react.context"), h = Symbol.for("react.forward_ref"), $ = Symbol.for("react.suspense"), R = Symbol.for("react.suspense_list"), ce = Symbol.for("react.memo"), W = Symbol.for("react.lazy"), je = Symbol.for("react.activity"), Ce = Symbol.for("react.legacy_hidden"), Se = Symbol.for("react.memo_cache_sentinel"), z = Symbol.for("react.view_transition"), ie = Symbol.for("react.recoverable"), q = Symbol.iterator;
  function Z(e) {
    return e === null || typeof e != "object" ? null : (e = q && e[q] || e["@@iterator"], typeof e == "function" ? e : null);
  }
  var ke = Symbol.for("react.client.reference");
  function Be(e) {
    if (e == null) return null;
    if (typeof e == "function")
      return e.$$typeof === ke ? null : e.displayName || e.name || null;
    if (typeof e == "string") return e;
    switch (e) {
      case ze:
        return "Fragment";
      case le:
        return "Profiler";
      case ne:
        return "StrictMode";
      case $:
        return "Suspense";
      case R:
        return "SuspenseList";
      case je:
        return "Activity";
      case z:
        return "ViewTransition";
    }
    if (typeof e == "object")
      switch (e.$$typeof) {
        case xe:
          return "Portal";
        case Y:
          return e.displayName || "Context";
        case J:
          return (e._context.displayName || "Context") + ".Consumer";
        case h:
          var t = e.render;
          return e = e.displayName, e || (e = t.displayName || t.name || "", e = e !== "" ? "ForwardRef(" + e + ")" : "ForwardRef"), e;
        case ce:
          return t = e.displayName || null, t !== null ? t : Be(e.type) || "Memo";
        case W:
          t = e._payload, e = e._init;
          try {
            return Be(e(t));
          } catch {
          }
      }
    return null;
  }
  var Oe = Array.isArray, oe = r.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, we = d.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, Qe = {
    pending: !1,
    data: null,
    method: null,
    action: null
  }, Ze = [], tt = -1;
  function it(e) {
    return { current: e };
  }
  function me(e) {
    0 > tt || (e.current = Ze[tt], Ze[tt] = null, tt--);
  }
  function Le(e, t) {
    tt++, Ze[tt] = e.current, e.current = t;
  }
  var at = it(null), Pe = it(null), kt = it(null), _t = it(null);
  function rt(e, t) {
    switch (Le(kt, t), Le(Pe, e), Le(at, null), t.nodeType) {
      case 9:
      case 11:
        e = (e = t.documentElement) && (e = e.namespaceURI) ? Qh(e) : 0;
        break;
      default:
        if (e = t.tagName, t = t.namespaceURI)
          t = Qh(t), e = Vh(t, e);
        else
          switch (e) {
            case "svg":
              e = 1;
              break;
            case "math":
              e = 2;
              break;
            default:
              e = 0;
          }
    }
    me(at), Le(at, e);
  }
  function I() {
    me(at), me(Pe), me(kt);
  }
  function ue(e) {
    var t = e.memoizedState;
    t !== null && (yn._currentValue = t.memoizedState, Le(_t, e)), t = at.current;
    var a = Vh(t, e.type);
    t !== a && (Le(Pe, e), Le(at, a));
  }
  function fe(e) {
    Pe.current === e && (me(at), me(Pe)), _t.current === e && (me(_t), yn._currentValue = Qe);
  }
  var Ne, _e;
  function $e(e) {
    if (Ne === void 0)
      try {
        throw Error();
      } catch (a) {
        var t = a.stack.trim().match(/\n( *(at )?)/);
        Ne = t && t[1] || "", _e = -1 < a.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < a.stack.indexOf("@") ? "@unknown:0:0" : "";
      }
    return `
` + Ne + e + _e;
  }
  var We = !1;
  function Me(e, t) {
    if (!e || We) return "";
    We = !0;
    var a = Error.prepareStackTrace;
    Error.prepareStackTrace = void 0;
    try {
      var s = {
        DetermineComponentFrameRoot: function() {
          try {
            if (t) {
              var ye = function() {
                throw Error();
              };
              if (Object.defineProperty(ye.prototype, "props", {
                set: function() {
                  throw Error();
                }
              }), typeof Reflect == "object" && Reflect.construct) {
                try {
                  Reflect.construct(ye, []);
                } catch (Te) {
                  var V = Te;
                }
                Reflect.construct(e, [], ye);
              } else {
                try {
                  ye.call();
                } catch (Te) {
                  V = Te;
                }
                ye = !1;
                try {
                  var te = Object.getOwnPropertyDescriptor(
                    e.prototype,
                    "props"
                  );
                  Object.defineProperty(e.prototype, "props", {
                    configurable: !0,
                    set: function() {
                      throw Error();
                    }
                  }), ye = !0, new e();
                } finally {
                  ye && (te !== void 0 ? Object.defineProperty(e.prototype, "props", te) : delete e.prototype.props);
                }
              }
            } else {
              try {
                throw Error();
              } catch (Te) {
                V = Te;
              }
              (ye = e()) && typeof ye.catch == "function" && ye.catch(function() {
              });
            }
          } catch (Te) {
            if (Te && V && typeof Te.stack == "string")
              return [Te.stack, V.stack];
          }
          return [null, null];
        }
      };
      s.DetermineComponentFrameRoot.displayName = "DetermineComponentFrameRoot";
      var n = Object.getOwnPropertyDescriptor(
        s.DetermineComponentFrameRoot,
        "name"
      );
      n && n.configurable && Object.defineProperty(
        s.DetermineComponentFrameRoot,
        "name",
        { value: "DetermineComponentFrameRoot" }
      );
      var i = s.DetermineComponentFrameRoot(), o = i[0], m = i[1];
      if (o && m) {
        var k = o.split(`
`), K = m.split(`
`);
        for (n = s = 0; s < k.length && !k[s].includes("DetermineComponentFrameRoot"); )
          s++;
        for (; n < K.length && !K[n].includes(
          "DetermineComponentFrameRoot"
        ); )
          n++;
        if (s === k.length || n === K.length)
          for (s = k.length - 1, n = K.length - 1; 1 <= s && 0 <= n && k[s] !== K[n]; )
            n--;
        for (; 1 <= s && 0 <= n; s--, n--)
          if (k[s] !== K[n]) {
            if (s !== 1 || n !== 1)
              do
                if (s--, n--, 0 > n || k[s] !== K[n]) {
                  var se = `
` + k[s].replace(" at new ", " at ");
                  return e.displayName && se.includes("<anonymous>") && (se = se.replace("<anonymous>", e.displayName)), se;
                }
              while (1 <= s && 0 <= n);
            break;
          }
      }
    } finally {
      We = !1, Error.prepareStackTrace = a;
    }
    return (a = e ? e.displayName || e.name : "") ? $e(a) : "";
  }
  function bt(e, t) {
    switch (e.tag) {
      case 26:
      case 27:
      case 5:
        return $e(e.type);
      case 16:
        return $e("Lazy");
      case 13:
        return e.child !== t && t !== null ? $e("Suspense Fallback") : $e("Suspense");
      case 19:
        return $e("SuspenseList");
      case 0:
      case 15:
        return Me(e.type, !1);
      case 11:
        return Me(e.type.render, !1);
      case 1:
        return Me(e.type, !0);
      case 31:
        return $e("Activity");
      case 30:
        return $e("ViewTransition");
      default:
        return "";
    }
  }
  function L(e) {
    try {
      var t = "", a = null;
      do
        t += bt(e, a), a = e, e = e.return;
      while (e);
      return t;
    } catch (s) {
      return `
Error generating stack: ` + s.message + `
` + s.stack;
    }
  }
  var De = Object.prototype.hasOwnProperty, xt = c.unstable_scheduleCallback, Dt = c.unstable_cancelCallback, Qt = c.unstable_shouldYield, sa = c.unstable_requestPaint, lt = c.unstable_now, Rt = c.unstable_getCurrentPriorityLevel, ia = c.unstable_ImmediatePriority, Et = c.unstable_UserBlockingPriority, ca = c.unstable_NormalPriority, zt = c.unstable_LowPriority, E = c.unstable_IdlePriority, pe = c.log, be = c.unstable_setDisableYieldValue, T = null, re = null;
  function D(e) {
    if (typeof pe == "function" && be(e), re && typeof re.setStrictMode == "function")
      try {
        re.setStrictMode(T, e);
      } catch {
      }
  }
  var de = Math.clz32 ? Math.clz32 : Ye, Ee = Math.log, Ie = Math.LN2;
  function Ye(e) {
    return e >>>= 0, e === 0 ? 32 : 31 - (Ee(e) / Ie | 0) | 0;
  }
  var Ve = 256, Nt = 262144, Lt = 4194304;
  function ht(e) {
    var t = e & 42;
    if (t !== 0) return t;
    switch (e & -e) {
      case 1:
        return 1;
      case 2:
        return 2;
      case 4:
        return 4;
      case 8:
        return 8;
      case 16:
        return 16;
      case 32:
        return 32;
      case 64:
        return 64;
      case 128:
        return 128;
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
        return e & -e;
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return e & 3932160;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        return e & 62914560;
      case 67108864:
        return 67108864;
      case 134217728:
        return 134217728;
      case 268435456:
        return 268435456;
      case 536870912:
        return 536870912;
      case 1073741824:
        return 0;
      default:
        return e;
    }
  }
  function It(e, t, a) {
    var s = e.pendingLanes;
    if (s === 0) return 0;
    var n = 0, i = e.suspendedLanes, o = e.pingedLanes;
    e = e.warmLanes;
    var m = s & 134217727;
    return m !== 0 ? (s = m & ~i, s !== 0 ? n = ht(s) : (o &= m, o !== 0 ? n = ht(o) : a || (a = m & ~e, a !== 0 && (n = ht(a))))) : (m = s & ~i, m !== 0 ? n = ht(m) : o !== 0 ? n = ht(o) : a || (a = s & ~e, a !== 0 && (n = ht(a)))), n === 0 ? 0 : t !== 0 && t !== n && (t & i) === 0 && (i = n & -n, a = t & -t, i >= a || i === 32 && (a & 4194048) !== 0) ? t : n;
  }
  function kl(e, t) {
    return (e.pendingLanes & ~(e.suspendedLanes & ~e.pingedLanes) & t) === 0;
  }
  function Oi(e, t) {
    (t & 8) !== 0 && (t |= t & 32);
    var a = e.entangledLanes;
    if (a !== 0)
      for (e = e.entanglements, a &= t; 0 < a; ) {
        var s = 31 - de(a), n = 1 << s;
        t |= e[s], a &= ~n;
      }
    return t;
  }
  function Di(e, t) {
    switch (e) {
      case 1:
      case 2:
      case 4:
      case 8:
      case 64:
        return t + 250;
      case 16:
      case 32:
      case 128:
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return t + 5e3;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        return -1;
      case 67108864:
      case 134217728:
      case 268435456:
      case 536870912:
      case 1073741824:
        return -1;
      default:
        return -1;
    }
  }
  function Ri() {
    var e = Lt;
    return Lt <<= 1, (Lt & 62914560) === 0 && (Lt = 4194304), e;
  }
  function zn(e) {
    for (var t = [], a = 0; 31 > a; a++) t.push(e);
    return t;
  }
  function ts(e, t) {
    e.pendingLanes |= t, t !== 268435456 && (e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0);
  }
  function go(e, t, a, s, n, i) {
    var o = e.pendingLanes;
    e.pendingLanes = a, e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0, e.expiredLanes &= a, e.entangledLanes &= a, e.errorRecoveryDisabledLanes &= a, e.shellSuspendCounter = 0;
    var m = e.entanglements, k = e.expirationTimes, K = e.hiddenUpdates;
    for (a = o & ~a; 0 < a; ) {
      var se = 31 - de(a), ye = 1 << se;
      m[se] = 0, k[se] = -1;
      var V = K[se];
      if (V !== null)
        for (K[se] = null, se = 0; se < V.length; se++) {
          var te = V[se];
          te !== null && (te.lane &= -536870913);
        }
      a &= ~ye;
    }
    s !== 0 && C(e, s, 0), i !== 0 && n === 0 && e.tag !== 0 && (e.suspendedLanes |= i & ~(o & ~t));
  }
  function C(e, t, a) {
    e.pendingLanes |= t, e.suspendedLanes &= ~t;
    var s = 31 - de(t);
    e.entangledLanes |= t, e.entanglements[s] = e.entanglements[s] | 1073741824 | a & 261930;
  }
  function ve(e, t) {
    var a = e.entangledLanes |= t;
    for (e = e.entanglements; a; ) {
      var s = 31 - de(a), n = 1 << s;
      n & t | e[s] & t && (e[s] |= t), a &= ~n;
    }
  }
  function Re(e, t) {
    var a = t & -t;
    return a = (a & 42) !== 0 ? 1 : wt(a), (a & (e.suspendedLanes | t)) !== 0 ? 0 : a;
  }
  function wt(e) {
    switch (e) {
      case 2:
        e = 1;
        break;
      case 8:
        e = 4;
        break;
      case 32:
        e = 16;
        break;
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        e = 128;
        break;
      case 268435456:
        e = 134217728;
        break;
      default:
        e = 0;
    }
    return e;
  }
  function ba(e) {
    return e &= -e, 2 < e ? 8 < e ? (e & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
  }
  function as() {
    var e = we.p;
    return e !== 0 ? e : (e = window.event, e === void 0 ? 32 : _p(e.type));
  }
  function jd(e, t) {
    var a = we.p;
    try {
      return we.p = e, t();
    } finally {
      we.p = a;
    }
  }
  var rl = Math.random().toString(36).slice(2), Jt = "__reactFiber$" + rl, ha = "__reactProps$" + rl, Ts = "__reactContainer$" + rl, bd = "__reactEvents$" + rl, lg = "__reactListeners$" + rl, sg = "__reactHandles$" + rl, Nd = "__reactResources$" + rl, _n = "__reactMarker$" + rl, Ui = "__reactLoad$" + rl;
  function qi(e) {
    delete e[Jt], delete e[ha], delete e[lg], delete e[sg];
  }
  function ls(e) {
    var t;
    if (t = e[Jt]) return t;
    for (var a = e.parentNode; a; ) {
      if (t = a[Ts] || a[Jt]) {
        if (a = t.alternate, t.child !== null || a !== null && a.child !== null)
          for (e = op(e); e !== null; ) {
            if (a = e[Jt]) return a;
            e = op(e);
          }
        return t;
      }
      e = a, a = e.parentNode;
    }
    return null;
  }
  function Ms(e) {
    if (e = e[Jt] || e[Ts]) {
      var t = e.tag;
      if (t === 5 || t === 6 || t === 13 || t === 31 || t === 26 || t === 27 || t === 3)
        return e;
    }
    return null;
  }
  function Tn(e) {
    var t = e.tag;
    if (t === 5 || t === 26 || t === 27 || t === 6) return e.stateNode;
    throw Error(u(33));
  }
  function Es(e) {
    var t = e[Nd];
    return t || (t = e[Nd] = { hoistableStyles: /* @__PURE__ */ new Map(), hoistableScripts: /* @__PURE__ */ new Map() }), t;
  }
  function Xt(e) {
    e[_n] = !0;
  }
  function Sd(e) {
    e[Ui] = void 0;
  }
  var Cd = /* @__PURE__ */ new Set(), kd = {};
  function ss(e, t) {
    As(e, t), As(e + "Capture", t);
  }
  function As(e, t) {
    for (kd[e] = t, e = 0; e < t.length; e++)
      Cd.add(t[e]);
  }
  var ng = RegExp(
    "^[:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD][:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$"
  ), zd = {}, _d = {};
  function ig(e) {
    return De.call(_d, e) ? !0 : De.call(zd, e) ? !1 : ng.test(e) ? _d[e] = !0 : (zd[e] = !0, !1);
  }
  var dt = !1;
  function Td() {
    var e = dt;
    return dt = !1, e;
  }
  function Li(e, t, a) {
    if (ig(t))
      if (a === null) e.removeAttribute(t);
      else {
        switch (typeof a) {
          case "undefined":
          case "function":
          case "symbol":
            e.removeAttribute(t);
            return;
          case "boolean":
            var s = t.toLowerCase().slice(0, 5);
            if (s !== "data-" && s !== "aria-") {
              e.removeAttribute(t);
              return;
            }
        }
        e.setAttribute(t, a);
      }
  }
  function Bi(e, t, a) {
    if (a === null) e.removeAttribute(t);
    else {
      switch (typeof a) {
        case "undefined":
        case "function":
        case "symbol":
        case "boolean":
          e.removeAttribute(t);
          return;
      }
      e.setAttribute(t, a);
    }
  }
  function ul(e, t, a, s) {
    if (s === null) e.removeAttribute(a);
    else {
      switch (typeof s) {
        case "undefined":
        case "function":
        case "symbol":
        case "boolean":
          e.removeAttribute(a);
          return;
      }
      e.setAttributeNS(t, a, s);
    }
  }
  function Na(e) {
    switch (typeof e) {
      case "bigint":
      case "boolean":
      case "number":
      case "string":
      case "undefined":
        return e;
      case "object":
        return e;
      default:
        return "";
    }
  }
  function Md(e) {
    var t = e.type;
    return (e = e.nodeName) && e.toLowerCase() === "input" && (t === "checkbox" || t === "radio");
  }
  function cg(e, t, a) {
    var s = Object.getOwnPropertyDescriptor(
      e.constructor.prototype,
      t
    );
    if (!e.hasOwnProperty(t) && typeof s < "u" && typeof s.get == "function" && typeof s.set == "function") {
      var n = s.get, i = s.set;
      return Object.defineProperty(e, t, {
        configurable: !0,
        get: function() {
          return n.call(this);
        },
        set: function(o) {
          a = "" + o, i.call(this, o);
        }
      }), Object.defineProperty(e, t, {
        enumerable: s.enumerable
      }), {
        getValue: function() {
          return a;
        },
        setValue: function(o) {
          a = "" + o;
        },
        stopTracking: function() {
          e._valueTracker = null, delete e[t];
        }
      };
    }
  }
  function vo(e) {
    if (!e._valueTracker) {
      var t = Md(e) ? "checked" : "value";
      e._valueTracker = cg(
        e,
        t,
        "" + e[t]
      );
    }
  }
  function Ed(e) {
    if (!e) return !1;
    var t = e._valueTracker;
    if (!t) return !0;
    var a = t.getValue(), s = "";
    return e && (s = Md(e) ? e.checked ? "true" : "false" : e.value), e = s, e !== a ? (t.setValue(e), !0) : !1;
  }
  var og = /[\n"\\]/g;
  function Da(e) {
    return e.replace(
      og,
      function(t) {
        return "\\" + t.charCodeAt(0).toString(16) + " ";
      }
    );
  }
  function xo(e, t, a, s, n, i, o, m) {
    e.name = "", o != null && typeof o != "function" && typeof o != "symbol" && typeof o != "boolean" ? e.type = o : e.removeAttribute("type"), t != null ? o === "number" ? (t === 0 && e.value === "" || e.value != t) && (e.value = "" + Na(t)) : e.value !== "" + Na(t) && (e.value = "" + Na(t)) : o !== "submit" && o !== "reset" || e.removeAttribute("value"), t != null ? o === "number" && e.value == t ? wo(e, Na(e.value)) : wo(e, Na(t)) : a != null ? wo(e, Na(a)) : s != null && e.removeAttribute("value"), n == null && i != null && (e.defaultChecked = !!i), n != null && (e.checked = n && typeof n != "function" && typeof n != "symbol"), m != null && typeof m != "function" && typeof m != "symbol" && typeof m != "boolean" ? e.name = "" + Na(m) : e.removeAttribute("name");
  }
  function Ad(e, t, a, s, n, i, o, m) {
    if (i != null && typeof i != "function" && typeof i != "symbol" && typeof i != "boolean" && (e.type = i), t != null || a != null) {
      if (!(i !== "submit" && i !== "reset" || t != null)) {
        vo(e);
        return;
      }
      a = a != null ? "" + Na(a) : "", t = t != null ? "" + Na(t) : a, m || t === e.value || (e.value = t), e.defaultValue = t;
    }
    s = s ?? n, s = typeof s != "function" && typeof s != "symbol" && !!s, e.checked = m ? e.checked : !!s, e.defaultChecked = !!s, o != null && typeof o != "function" && typeof o != "symbol" && typeof o != "boolean" && (e.name = o), vo(e);
  }
  function wo(e, t) {
    e.defaultValue !== "" + t && (e.defaultValue = "" + t);
  }
  function Os(e, t, a, s) {
    if (e = e.options, t) {
      t = {};
      for (var n = 0; n < a.length; n++)
        t["$" + a[n]] = !0;
      for (a = 0; a < e.length; a++)
        n = t.hasOwnProperty("$" + e[a].value), e[a].selected !== n && (e[a].selected = n), n && s && (e[a].defaultSelected = !0);
    } else {
      for (a = "" + Na(a), t = null, n = 0; n < e.length; n++) {
        if (e[n].value === a) {
          e[n].selected = !0, s && (e[n].defaultSelected = !0);
          return;
        }
        t !== null || e[n].disabled || (t = e[n]);
      }
      t !== null && (t.selected = !0);
    }
  }
  function Od(e, t, a) {
    if (t != null && (t = "" + Na(t), t !== e.value && (e.value = t), a == null)) {
      e.defaultValue !== t && (e.defaultValue = t);
      return;
    }
    e.defaultValue = a != null ? "" + Na(a) : "";
  }
  function Dd(e, t, a, s) {
    if (t == null) {
      if (s != null) {
        if (a != null) throw Error(u(92));
        if (Oe(s)) {
          if (1 < s.length) throw Error(u(93));
          s = s[0];
        }
        a = s;
      }
      a == null && (a = ""), t = a;
    }
    a = Na(t), e.defaultValue = a, s = e.textContent, s === a && s !== "" && s !== null && (e.value = s), vo(e);
  }
  function Ds(e, t) {
    if (t) {
      var a = e.firstChild;
      if (a && a === e.lastChild && a.nodeType === 3) {
        a.nodeValue = t;
        return;
      }
    }
    e.textContent = t;
  }
  var rg = new Set(
    "animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp msAnimationIterationCount msFlex msZoom msFlexGrow msFlexNegative msFlexOrder msFlexPositive msFlexShrink msGridColumn msGridColumnSpan msGridRow msGridRowSpan WebkitAnimationIterationCount WebkitBoxFlex WebKitBoxFlexGroup WebkitBoxOrdinalGroup WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexGrow WebkitFlexPositive WebkitFlexShrink WebkitLineClamp".split(
      " "
    )
  );
  function Rd(e, t, a) {
    var s = t.indexOf("--") === 0;
    a == null || typeof a == "boolean" || a === "" ? s ? e.setProperty(t, "") : t === "float" ? e.cssFloat = "" : e[t] = "" : s ? e.setProperty(t, a) : typeof a != "number" || a === 0 || rg.has(t) ? t === "float" ? e.cssFloat = a : e[t] = ("" + a).trim() : e[t] = a + "px";
  }
  function Ud(e, t, a) {
    if (t != null && typeof t != "object")
      throw Error(u(62));
    if (e = e.style, a != null) {
      for (var s in a)
        !a.hasOwnProperty(s) || t != null && t.hasOwnProperty(s) || (s.indexOf("--") === 0 ? e.setProperty(s, "") : s === "float" ? e.cssFloat = "" : e[s] = "", dt = !0);
      for (var n in t)
        s = t[n], t.hasOwnProperty(n) && a[n] !== s && (Rd(e, n, s), dt = !0);
    } else
      for (var i in t)
        t.hasOwnProperty(i) && Rd(e, i, t[i]);
  }
  function jo(e) {
    if (e.indexOf("-") === -1) return !1;
    switch (e) {
      case "annotation-xml":
      case "color-profile":
      case "font-face":
      case "font-face-src":
      case "font-face-uri":
      case "font-face-format":
      case "font-face-name":
      case "missing-glyph":
        return !1;
      default:
        return !0;
    }
  }
  var ug = /* @__PURE__ */ new Map([
    ["acceptCharset", "accept-charset"],
    ["htmlFor", "for"],
    ["httpEquiv", "http-equiv"],
    ["crossOrigin", "crossorigin"],
    ["accentHeight", "accent-height"],
    ["alignmentBaseline", "alignment-baseline"],
    ["arabicForm", "arabic-form"],
    ["baselineShift", "baseline-shift"],
    ["capHeight", "cap-height"],
    ["clipPath", "clip-path"],
    ["clipRule", "clip-rule"],
    ["colorInterpolation", "color-interpolation"],
    ["colorInterpolationFilters", "color-interpolation-filters"],
    ["colorProfile", "color-profile"],
    ["colorRendering", "color-rendering"],
    ["dominantBaseline", "dominant-baseline"],
    ["enableBackground", "enable-background"],
    ["fillOpacity", "fill-opacity"],
    ["fillRule", "fill-rule"],
    ["floodColor", "flood-color"],
    ["floodOpacity", "flood-opacity"],
    ["fontFamily", "font-family"],
    ["fontSize", "font-size"],
    ["fontSizeAdjust", "font-size-adjust"],
    ["fontStretch", "font-stretch"],
    ["fontStyle", "font-style"],
    ["fontVariant", "font-variant"],
    ["fontWeight", "font-weight"],
    ["glyphName", "glyph-name"],
    ["glyphOrientationHorizontal", "glyph-orientation-horizontal"],
    ["glyphOrientationVertical", "glyph-orientation-vertical"],
    ["horizAdvX", "horiz-adv-x"],
    ["horizOriginX", "horiz-origin-x"],
    ["imageRendering", "image-rendering"],
    ["letterSpacing", "letter-spacing"],
    ["lightingColor", "lighting-color"],
    ["markerEnd", "marker-end"],
    ["markerMid", "marker-mid"],
    ["markerStart", "marker-start"],
    ["maskType", "mask-type"],
    ["overlinePosition", "overline-position"],
    ["overlineThickness", "overline-thickness"],
    ["paintOrder", "paint-order"],
    ["panose-1", "panose-1"],
    ["pointerEvents", "pointer-events"],
    ["renderingIntent", "rendering-intent"],
    ["shapeRendering", "shape-rendering"],
    ["stopColor", "stop-color"],
    ["stopOpacity", "stop-opacity"],
    ["strikethroughPosition", "strikethrough-position"],
    ["strikethroughThickness", "strikethrough-thickness"],
    ["strokeDasharray", "stroke-dasharray"],
    ["strokeDashoffset", "stroke-dashoffset"],
    ["strokeLinecap", "stroke-linecap"],
    ["strokeLinejoin", "stroke-linejoin"],
    ["strokeMiterlimit", "stroke-miterlimit"],
    ["strokeOpacity", "stroke-opacity"],
    ["strokeWidth", "stroke-width"],
    ["textAnchor", "text-anchor"],
    ["textDecoration", "text-decoration"],
    ["textRendering", "text-rendering"],
    ["transformOrigin", "transform-origin"],
    ["underlinePosition", "underline-position"],
    ["underlineThickness", "underline-thickness"],
    ["unicodeBidi", "unicode-bidi"],
    ["unicodeRange", "unicode-range"],
    ["unitsPerEm", "units-per-em"],
    ["vAlphabetic", "v-alphabetic"],
    ["vHanging", "v-hanging"],
    ["vIdeographic", "v-ideographic"],
    ["vMathematical", "v-mathematical"],
    ["vectorEffect", "vector-effect"],
    ["vertAdvY", "vert-adv-y"],
    ["vertOriginX", "vert-origin-x"],
    ["vertOriginY", "vert-origin-y"],
    ["wordSpacing", "word-spacing"],
    ["writingMode", "writing-mode"],
    ["xmlnsXlink", "xmlns:xlink"],
    ["xHeight", "x-height"]
  ]), dg = /^[\u0000-\u001F ]*j[\r\n\t]*a[\r\n\t]*v[\r\n\t]*a[\r\n\t]*s[\r\n\t]*c[\r\n\t]*r[\r\n\t]*i[\r\n\t]*p[\r\n\t]*t[\r\n\t]*:/i;
  function Hi(e) {
    return dg.test("" + e) ? "javascript:throw new Error('React has blocked a javascript: URL as a security precaution.')" : e;
  }
  function Ja() {
  }
  var bo = null;
  function No(e) {
    return e = e.target || e.srcElement || window, e.correspondingUseElement && (e = e.correspondingUseElement), e.nodeType === 3 ? e.parentNode : e;
  }
  var Rs = null, Us = null;
  function qd(e) {
    var t = Ms(e);
    if (t && (e = t.stateNode)) {
      var a = e[ha] || null;
      e: switch (e = t.stateNode, t.type) {
        case "input":
          if (xo(
            e,
            a.value,
            a.defaultValue,
            a.defaultValue,
            a.checked,
            a.defaultChecked,
            a.type,
            a.name
          ), t = a.name, a.type === "radio" && t != null) {
            for (a = e; a.parentNode; ) a = a.parentNode;
            for (a = a.querySelectorAll(
              'input[name="' + Da(
                "" + t
              ) + '"][type="radio"]'
            ), t = 0; t < a.length; t++) {
              var s = a[t];
              if (s !== e && s.form === e.form) {
                var n = s[ha] || null;
                if (!n) throw Error(u(90));
                xo(
                  s,
                  n.value,
                  n.defaultValue,
                  n.defaultValue,
                  n.checked,
                  n.defaultChecked,
                  n.type,
                  n.name
                );
              }
            }
            for (t = 0; t < a.length; t++)
              s = a[t], s.form === e.form && Ed(s);
          }
          break e;
        case "textarea":
          Od(e, a.value, a.defaultValue);
          break e;
        case "select":
          t = a.value, t != null && Os(e, !!a.multiple, t, !1);
      }
    }
  }
  var So = !1;
  function Ld(e, t, a) {
    if (So) return e(t, a);
    So = !0;
    try {
      var s = e(t);
      return s;
    } finally {
      if (So = !1, (Rs !== null || Us !== null) && (Hc(), Rs && (t = Rs, e = Us, Us = Rs = null, qd(t), e)))
        for (t = 0; t < e.length; t++) qd(e[t]);
    }
  }
  function Mn(e, t) {
    var a = e.stateNode;
    if (a === null) return null;
    var s = a[ha] || null;
    if (s === null) return null;
    a = s[t];
    e: switch (t) {
      case "onClick":
      case "onClickCapture":
      case "onDoubleClick":
      case "onDoubleClickCapture":
      case "onMouseDown":
      case "onMouseDownCapture":
      case "onMouseMove":
      case "onMouseMoveCapture":
      case "onMouseUp":
      case "onMouseUpCapture":
      case "onMouseEnter":
        (s = !s.disabled) || (e = e.type, s = !(e === "button" || e === "input" || e === "select" || e === "textarea")), e = !s;
        break e;
      default:
        e = !1;
    }
    if (e) return null;
    if (a && typeof a != "function")
      throw Error(
        u(231, t, typeof a)
      );
    return a;
  }
  var dl = !(typeof window > "u" || typeof window.document > "u" || typeof window.document.createElement > "u"), Co = !1;
  if (dl)
    try {
      var En = {};
      Object.defineProperty(En, "passive", {
        get: function() {
          Co = !0;
        }
      }), window.addEventListener("test", En, En), window.removeEventListener("test", En, En);
    } catch {
      Co = !1;
    }
  var zl = null, ko = null, $i = null;
  function Bd() {
    if ($i) return $i;
    var e, t = ko, a = t.length, s, n = "value" in zl ? zl.value : zl.textContent, i = n.length;
    for (e = 0; e < a && t[e] === n[e]; e++) ;
    var o = a - e;
    for (s = 1; s <= o && t[a - s] === n[i - s]; s++) ;
    return $i = n.slice(e, 1 < s ? 1 - s : void 0);
  }
  function Yi(e) {
    var t = e.keyCode;
    return "charCode" in e ? (e = e.charCode, e === 0 && t === 13 && (e = 13)) : e = t, e === 10 && (e = 13), 32 <= e || e === 13 ? e : 0;
  }
  function Gi() {
    return !0;
  }
  function Hd() {
    return !1;
  }
  function oa(e) {
    function t(a, s, n, i, o) {
      this._reactName = a, this._targetInst = n, this.type = s, this.nativeEvent = i, this.target = o, this.currentTarget = null;
      for (var m in e)
        e.hasOwnProperty(m) && (a = e[m], this[m] = a ? a(i) : i[m]);
      return this.isDefaultPrevented = (i.defaultPrevented != null ? i.defaultPrevented : i.returnValue === !1) ? Gi : Hd, this.isPropagationStopped = Hd, this;
    }
    return _(t.prototype, {
      preventDefault: function() {
        this.defaultPrevented = !0;
        var a = this.nativeEvent;
        a && (a.preventDefault ? a.preventDefault() : typeof a.returnValue != "unknown" && (a.returnValue = !1), this.isDefaultPrevented = Gi);
      },
      stopPropagation: function() {
        var a = this.nativeEvent;
        a && (a.stopPropagation ? a.stopPropagation() : typeof a.cancelBubble != "unknown" && (a.cancelBubble = !0), this.isPropagationStopped = Gi);
      },
      persist: function() {
      },
      isPersistent: Gi
    }), t;
  }
  var _l = {
    eventPhase: 0,
    bubbles: 0,
    cancelable: 0,
    timeStamp: function(e) {
      return e.timeStamp || Date.now();
    },
    defaultPrevented: 0,
    isTrusted: 0
  }, Qi = oa(_l), An = _({}, _l, { view: 0, detail: 0 }), fg = oa(An), zo, _o, On, Vi = _({}, An, {
    screenX: 0,
    screenY: 0,
    clientX: 0,
    clientY: 0,
    pageX: 0,
    pageY: 0,
    ctrlKey: 0,
    shiftKey: 0,
    altKey: 0,
    metaKey: 0,
    getModifierState: Mo,
    button: 0,
    buttons: 0,
    relatedTarget: function(e) {
      return e.relatedTarget === void 0 ? e.fromElement === e.srcElement ? e.toElement : e.fromElement : e.relatedTarget;
    },
    movementX: function(e) {
      return "movementX" in e ? e.movementX : (e !== On && (On && e.type === "mousemove" ? (zo = e.screenX - On.screenX, _o = e.screenY - On.screenY) : _o = zo = 0, On = e), zo);
    },
    movementY: function(e) {
      return "movementY" in e ? e.movementY : _o;
    }
  }), $d = oa(Vi), mg = _({}, Vi, { dataTransfer: 0 }), hg = oa(mg), pg = _({}, An, { relatedTarget: 0 }), To = oa(pg), yg = _({}, _l, {
    animationName: 0,
    elapsedTime: 0,
    pseudoElement: 0
  }), gg = oa(yg), vg = _({}, _l, {
    clipboardData: function(e) {
      return "clipboardData" in e ? e.clipboardData : window.clipboardData;
    }
  }), xg = oa(vg), wg = _({}, _l, { data: 0 }), Yd = oa(wg), jg = {
    Esc: "Escape",
    Spacebar: " ",
    Left: "ArrowLeft",
    Up: "ArrowUp",
    Right: "ArrowRight",
    Down: "ArrowDown",
    Del: "Delete",
    Win: "OS",
    Menu: "ContextMenu",
    Apps: "ContextMenu",
    Scroll: "ScrollLock",
    MozPrintableKey: "Unidentified"
  }, bg = {
    8: "Backspace",
    9: "Tab",
    12: "Clear",
    13: "Enter",
    16: "Shift",
    17: "Control",
    18: "Alt",
    19: "Pause",
    20: "CapsLock",
    27: "Escape",
    32: " ",
    33: "PageUp",
    34: "PageDown",
    35: "End",
    36: "Home",
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    45: "Insert",
    46: "Delete",
    112: "F1",
    113: "F2",
    114: "F3",
    115: "F4",
    116: "F5",
    117: "F6",
    118: "F7",
    119: "F8",
    120: "F9",
    121: "F10",
    122: "F11",
    123: "F12",
    144: "NumLock",
    145: "ScrollLock",
    224: "Meta"
  }, Ng = {
    Alt: "altKey",
    Control: "ctrlKey",
    Meta: "metaKey",
    Shift: "shiftKey"
  };
  function Sg(e) {
    var t = this.nativeEvent;
    return t.getModifierState ? t.getModifierState(e) : (e = Ng[e]) ? !!t[e] : !1;
  }
  function Mo() {
    return Sg;
  }
  var Cg = _({}, An, {
    key: function(e) {
      if (e.key) {
        var t = jg[e.key] || e.key;
        if (t !== "Unidentified") return t;
      }
      return e.type === "keypress" ? (e = Yi(e), e === 13 ? "Enter" : String.fromCharCode(e)) : e.type === "keydown" || e.type === "keyup" ? bg[e.keyCode] || "Unidentified" : "";
    },
    code: 0,
    location: 0,
    ctrlKey: 0,
    shiftKey: 0,
    altKey: 0,
    metaKey: 0,
    repeat: 0,
    locale: 0,
    getModifierState: Mo,
    charCode: function(e) {
      return e.type === "keypress" ? Yi(e) : 0;
    },
    keyCode: function(e) {
      return e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
    },
    which: function(e) {
      return e.type === "keypress" ? Yi(e) : e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
    }
  }), kg = oa(Cg), zg = _({}, Vi, {
    pointerId: 0,
    width: 0,
    height: 0,
    pressure: 0,
    tangentialPressure: 0,
    tiltX: 0,
    tiltY: 0,
    twist: 0,
    pointerType: 0,
    isPrimary: 0
  }), Gd = oa(zg), _g = _({}, _l, { submitter: 0 }), Tg = oa(_g), Mg = _({}, An, {
    touches: 0,
    targetTouches: 0,
    changedTouches: 0,
    altKey: 0,
    metaKey: 0,
    ctrlKey: 0,
    shiftKey: 0,
    getModifierState: Mo
  }), Eg = oa(Mg), Ag = _({}, _l, {
    propertyName: 0,
    elapsedTime: 0,
    pseudoElement: 0
  }), Og = oa(Ag), Dg = _({}, Vi, {
    deltaX: function(e) {
      return "deltaX" in e ? e.deltaX : "wheelDeltaX" in e ? -e.wheelDeltaX : 0;
    },
    deltaY: function(e) {
      return "deltaY" in e ? e.deltaY : "wheelDeltaY" in e ? -e.wheelDeltaY : "wheelDelta" in e ? -e.wheelDelta : 0;
    },
    deltaZ: 0,
    deltaMode: 0
  }), Rg = oa(Dg), Ug = _({}, _l, {
    newState: 0,
    oldState: 0,
    source: 0
  }), qg = oa(Ug), Lg = [9, 13, 27, 32], Eo = dl && "CompositionEvent" in window, Dn = null;
  dl && "documentMode" in document && (Dn = document.documentMode);
  var Bg = dl && "TextEvent" in window && !Dn, Qd = dl && (!Eo || Dn && 8 < Dn && 11 >= Dn), Vd = " ", Id = !1;
  function Xd(e, t) {
    switch (e) {
      case "keyup":
        return Lg.indexOf(t.keyCode) !== -1;
      case "keydown":
        return t.keyCode !== 229;
      case "keypress":
      case "mousedown":
      case "focusout":
        return !0;
      default:
        return !1;
    }
  }
  function Kd(e) {
    return e = e.detail, typeof e == "object" && "data" in e ? e.data : null;
  }
  var qs = !1;
  function Hg(e, t) {
    switch (e) {
      case "compositionend":
        return Kd(t);
      case "keypress":
        return t.which !== 32 ? null : (Id = !0, Vd);
      case "textInput":
        return e = t.data, e === Vd && Id ? null : e;
      default:
        return null;
    }
  }
  function $g(e, t) {
    if (qs)
      return e === "compositionend" || !Eo && Xd(e, t) ? (e = Bd(), $i = ko = zl = null, qs = !1, e) : null;
    switch (e) {
      case "paste":
        return null;
      case "keypress":
        if (!(t.ctrlKey || t.altKey || t.metaKey) || t.ctrlKey && t.altKey) {
          if (t.char && 1 < t.char.length)
            return t.char;
          if (t.which) return String.fromCharCode(t.which);
        }
        return null;
      case "compositionend":
        return Qd && t.locale !== "ko" ? null : t.data;
      default:
        return null;
    }
  }
  var Yg = {
    color: !0,
    date: !0,
    datetime: !0,
    "datetime-local": !0,
    email: !0,
    month: !0,
    number: !0,
    password: !0,
    range: !0,
    search: !0,
    tel: !0,
    text: !0,
    time: !0,
    url: !0,
    week: !0
  };
  function Zd(e) {
    var t = e && e.nodeName && e.nodeName.toLowerCase();
    return t === "input" ? !!Yg[e.type] : t === "textarea";
  }
  function Wd(e, t, a, s) {
    Rs ? Us ? Us.push(s) : Us = [s] : Rs = s, t = Ic(t, "onChange"), 0 < t.length && (a = new Qi(
      "onChange",
      "change",
      null,
      a,
      s
    ), e.push({ event: a, listeners: t }));
  }
  var Rn = null, Un = null;
  function Gg(e) {
    Lh(e, 0);
  }
  function Ii(e) {
    var t = Tn(e);
    if (Ed(t)) return e;
  }
  function Jd(e, t) {
    if (e === "change") return t;
  }
  var Fd = !1;
  if (dl) {
    var Ao;
    if (dl) {
      var Oo = "oninput" in document;
      if (!Oo) {
        var Pd = document.createElement("div");
        Pd.setAttribute("oninput", "return;"), Oo = typeof Pd.oninput == "function";
      }
      Ao = Oo;
    } else Ao = !1;
    Fd = Ao && (!document.documentMode || 9 < document.documentMode);
  }
  function ef() {
    Rn && (Rn.detachEvent("onpropertychange", tf), Un = Rn = null);
  }
  function tf(e) {
    if (e.propertyName === "value" && Ii(Un)) {
      var t = [];
      Wd(
        t,
        Un,
        e,
        No(e)
      ), Ld(Gg, t);
    }
  }
  function Qg(e, t, a) {
    e === "focusin" ? (ef(), Rn = t, Un = a, Rn.attachEvent("onpropertychange", tf)) : e === "focusout" && ef();
  }
  function Vg(e) {
    if (e === "selectionchange" || e === "keyup" || e === "keydown")
      return Ii(Un);
  }
  function Ig(e, t) {
    if (e === "click") return Ii(t);
  }
  function Xg(e, t) {
    if (e === "input" || e === "change")
      return Ii(t);
  }
  function Kg(e, t) {
    return e === t && (e !== 0 || 1 / e === 1 / t) || e !== e && t !== t;
  }
  var Sa = typeof Object.is == "function" ? Object.is : Kg;
  function qn(e, t) {
    if (Sa(e, t)) return !0;
    if (typeof e != "object" || e === null || typeof t != "object" || t === null)
      return !1;
    var a = Object.keys(e), s = Object.keys(t);
    if (a.length !== s.length) return !1;
    for (s = 0; s < a.length; s++) {
      var n = a[s];
      if (!De.call(t, n) || !Sa(e[n], t[n]))
        return !1;
    }
    return !0;
  }
  function Do(e) {
    if (e = e || (typeof document < "u" ? document : void 0), typeof e > "u") return null;
    try {
      return e.activeElement || e.body;
    } catch {
      return e.body;
    }
  }
  function af(e) {
    for (; e && e.firstChild; ) e = e.firstChild;
    return e;
  }
  function lf(e, t) {
    var a = af(e);
    e = 0;
    for (var s; a; ) {
      if (a.nodeType === 3) {
        if (s = e + a.textContent.length, e <= t && s >= t)
          return { node: a, offset: t - e };
        e = s;
      }
      e: {
        for (; a; ) {
          if (a.nextSibling) {
            a = a.nextSibling;
            break e;
          }
          a = a.parentNode;
        }
        a = void 0;
      }
      a = af(a);
    }
  }
  function sf(e, t) {
    return e && t ? e === t ? !0 : e && e.nodeType === 3 ? !1 : t && t.nodeType === 3 ? sf(e, t.parentNode) : "contains" in e ? e.contains(t) : e.compareDocumentPosition ? !!(e.compareDocumentPosition(t) & 16) : !1 : !1;
  }
  function nf(e) {
    e = e != null && e.ownerDocument != null && e.ownerDocument.defaultView != null ? e.ownerDocument.defaultView : window;
    for (var t = Do(e.document); t instanceof e.HTMLIFrameElement; ) {
      try {
        var a = typeof t.contentWindow.location.href == "string";
      } catch {
        a = !1;
      }
      if (a) e = t.contentWindow;
      else break;
      t = Do(e.document);
    }
    return t;
  }
  function Ro(e) {
    var t = e && e.nodeName && e.nodeName.toLowerCase();
    return t && (t === "input" && (e.type === "text" || e.type === "search" || e.type === "tel" || e.type === "url" || e.type === "password") || t === "textarea" || e.contentEditable === "true");
  }
  var Zg = dl && "documentMode" in document && 11 >= document.documentMode, Ls = null, Uo = null, Ln = null, qo = !1;
  function cf(e, t, a) {
    var s = a.window === a ? a.document : a.nodeType === 9 ? a : a.ownerDocument;
    qo || Ls == null || Ls !== Do(s) || (s = Ls, "selectionStart" in s && Ro(s) ? s = { start: s.selectionStart, end: s.selectionEnd } : (s = (s.ownerDocument && s.ownerDocument.defaultView || window).getSelection(), s = {
      anchorNode: s.anchorNode,
      anchorOffset: s.anchorOffset,
      focusNode: s.focusNode,
      focusOffset: s.focusOffset
    }), Ln && qn(Ln, s) || (Ln = s, s = Ic(Uo, "onSelect"), 0 < s.length && (t = new Qi(
      "onSelect",
      "select",
      null,
      t,
      a
    ), e.push({ event: t, listeners: s }), t.target = Ls)));
  }
  function ns(e, t) {
    var a = {};
    return a[e.toLowerCase()] = t.toLowerCase(), a["Webkit" + e] = "webkit" + t, a["Moz" + e] = "moz" + t, a;
  }
  var Bs = {
    animationend: ns("Animation", "AnimationEnd"),
    animationiteration: ns("Animation", "AnimationIteration"),
    animationstart: ns("Animation", "AnimationStart"),
    transitionrun: ns("Transition", "TransitionRun"),
    transitionstart: ns("Transition", "TransitionStart"),
    transitioncancel: ns("Transition", "TransitionCancel"),
    transitionend: ns("Transition", "TransitionEnd")
  }, Lo = {}, of = {};
  dl && (of = document.createElement("div").style, "AnimationEvent" in window || (delete Bs.animationend.animation, delete Bs.animationiteration.animation, delete Bs.animationstart.animation), "TransitionEvent" in window || delete Bs.transitionend.transition);
  function is(e) {
    if (Lo[e]) return Lo[e];
    if (!Bs[e]) return e;
    var t = Bs[e], a;
    for (a in t)
      if (t.hasOwnProperty(a) && a in of)
        return Lo[e] = t[a];
    return e;
  }
  var rf = is("animationend"), uf = is("animationiteration"), df = is("animationstart"), Wg = is("transitionrun"), Jg = is("transitionstart"), Fg = is("transitioncancel"), ff = is("transitionend"), mf = /* @__PURE__ */ new Map(), Bo = "abort auxClick beforeToggle cancel canPlay canPlayThrough click close contextMenu copy cut drag dragEnd dragEnter dragExit dragLeave dragOver dragStart drop durationChange emptied encrypted ended error fullscreenChange fullscreenError gotPointerCapture input invalid keyDown keyPress keyUp load loadedData loadedMetadata loadStart lostPointerCapture mouseDown mouseMove mouseOut mouseOver mouseUp paste pause play playing pointerCancel pointerDown pointerMove pointerOut pointerOver pointerUp progress rateChange reset resize seeked seeking stalled submit suspend timeUpdate touchCancel touchEnd touchStart volumeChange scroll toggle touchMove waiting wheel".split(
    " "
  );
  Bo.push("scrollEnd");
  function Qa(e, t) {
    mf.set(e, t), ss(t, [e]);
  }
  var Pg = 0;
  function fl(e, t) {
    if (e.name != null && e.name !== "auto") return e.name;
    if (t.autoName !== null) return t.autoName;
    e = Ka.identifierPrefix;
    var a = Pg++;
    return e = "_" + e + "t_" + a.toString(32) + "_", t.autoName = e;
  }
  function hf(e) {
    if (e == null || typeof e == "string")
      return e;
    var t = null, a = nn;
    if (a !== null)
      for (var s = 0; s < a.length; s++) {
        var n = e[a[s]];
        if (n != null) {
          if (n === "none") return "none";
          t = t == null ? n : t + (" " + n);
        }
      }
    return t ?? e.default;
  }
  function ml(e, t) {
    return e = hf(e), t = hf(t), t == null ? e === "auto" ? null : e : t === "auto" ? null : t;
  }
  var Xi = typeof reportError == "function" ? reportError : function(e) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var t = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof e == "object" && e !== null && typeof e.message == "string" ? String(e.message) : String(e),
        error: e
      });
      if (!window.dispatchEvent(t)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", e);
      return;
    }
    console.error(e);
  }, Ra = [], Hs = 0, Ho = 0;
  function Ki() {
    for (var e = Hs, t = Ho = Hs = 0; t < e; ) {
      var a = Ra[t];
      Ra[t++] = null;
      var s = Ra[t];
      Ra[t++] = null;
      var n = Ra[t];
      Ra[t++] = null;
      var i = Ra[t];
      if (Ra[t++] = null, s !== null && n !== null) {
        var o = s.pending;
        o === null ? n.next = n : (n.next = o.next, o.next = n), s.pending = n;
      }
      i !== 0 && pf(a, n, i);
    }
  }
  function Zi(e, t, a, s) {
    Ra[Hs++] = e, Ra[Hs++] = t, Ra[Hs++] = a, Ra[Hs++] = s, Ho |= s, e.lanes |= s, e = e.alternate, e !== null && (e.lanes |= s);
  }
  function $o(e, t, a, s) {
    return Zi(e, t, a, s), Wi(e);
  }
  function cs(e, t) {
    return Zi(e, null, null, t), Wi(e);
  }
  function pf(e, t, a) {
    e.lanes |= a;
    var s = e.alternate;
    s !== null && (s.lanes |= a);
    for (var n = !1, i = e.return; i !== null; )
      i.childLanes |= a, s = i.alternate, s !== null && (s.childLanes |= a), i.tag === 22 && (e = i.stateNode, e === null || e._visibility & 1 || (n = !0)), e = i, i = i.return;
    return e.tag === 3 ? (i = e.stateNode, n && t !== null && (n = 31 - de(a), e = i.hiddenUpdates, s = e[n], s === null ? e[n] = [t] : s.push(t), t.lane = a | 536870912), i) : null;
  }
  function Wi(e) {
    if (50 < ii)
      throw ii = 0, Bc = null, Error(u(185));
    for (var t = e.return; t !== null; )
      e = t, t = e.return;
    return e.tag === 3 ? e.stateNode : null;
  }
  var $s = {};
  function ev(e, t, a, s) {
    this.tag = e, this.key = a, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = t, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = s, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
  }
  function pa(e, t, a, s) {
    return new ev(e, t, a, s);
  }
  function Yo(e) {
    return e = e.prototype, !(!e || !e.isReactComponent);
  }
  function hl(e, t) {
    var a = e.alternate;
    return a === null ? (a = pa(
      e.tag,
      t,
      e.key,
      e.mode
    ), a.elementType = e.elementType, a.type = e.type, a.stateNode = e.stateNode, a.alternate = e, e.alternate = a) : (a.pendingProps = t, a.type = e.type, a.flags = 0, a.subtreeFlags = 0, a.deletions = null), a.flags = e.flags & 1206910976, a.childLanes = e.childLanes, a.lanes = e.lanes, a.child = e.child, a.memoizedProps = e.memoizedProps, a.memoizedState = e.memoizedState, a.updateQueue = e.updateQueue, t = e.dependencies, a.dependencies = t === null ? null : { lanes: t.lanes, firstContext: t.firstContext }, a.sibling = e.sibling, a.index = e.index, a.ref = e.ref, a.refCleanup = e.refCleanup, a;
  }
  function yf(e, t) {
    e.flags &= 1206910978;
    var a = e.alternate;
    return a === null ? (e.childLanes = 0, e.lanes = t, e.child = null, e.subtreeFlags = 0, e.memoizedProps = null, e.memoizedState = null, e.updateQueue = null, e.dependencies = null, e.stateNode = null) : (e.childLanes = a.childLanes, e.lanes = a.lanes, e.child = a.child, e.subtreeFlags = 0, e.deletions = null, e.memoizedProps = a.memoizedProps, e.memoizedState = a.memoizedState, e.updateQueue = a.updateQueue, e.type = a.type, t = a.dependencies, e.dependencies = t === null ? null : {
      lanes: t.lanes,
      firstContext: t.firstContext
    }), e;
  }
  function Ji(e, t, a, s, n, i) {
    var o = 0;
    if (s = e, typeof s == "function") Yo(s) && (o = 1);
    else if (typeof s == "string")
      o = _x(
        e,
        a,
        at.current
      ) ? 26 : e === "html" || e === "head" || e === "body" ? 27 : 5;
    else
      e: switch (s) {
        case je:
          return e = pa(31, a, t, n), e.elementType = je, e.lanes = i, e;
        case ze:
          return os(a.children, n, i, t);
        case ne:
          o = 8, n |= 24;
          break;
        case le:
          return e = pa(12, a, t, n | 2), e.elementType = le, e.lanes = i, e;
        case $:
          return e = pa(13, a, t, n), e.elementType = $, e.lanes = i, e;
        case R:
          return e = pa(19, a, t, n), e.elementType = R, e.lanes = i, e;
        case Ce:
        case z:
          return e = n | 32, e = pa(30, a, t, e), e.elementType = z, e.lanes = i, e.stateNode = {
            autoName: null,
            paired: null,
            clones: null,
            ref: null
          }, e;
        default:
          if (typeof s == "object" && s !== null)
            switch (s.$$typeof) {
              case Y:
                o = 10;
                break e;
              case J:
                o = 9;
                break e;
              case h:
                o = 11;
                break e;
              case ce:
                o = 14;
                break e;
              case W:
                o = 16, s = null;
                break e;
            }
          o = 29, a = Error(
            u(130, e === null ? "null" : typeof e, "")
          ), s = null;
      }
    return t = pa(o, a, t, n), t.elementType = e, t.type = s, t.lanes = i, t;
  }
  function os(e, t, a, s) {
    return e = pa(7, e, s, t), e.lanes = a, e;
  }
  function Go(e, t, a) {
    return e = pa(6, e, null, t), e.lanes = a, e;
  }
  function gf(e) {
    var t = pa(18, null, null, 0);
    return t.stateNode = e, t;
  }
  function Qo(e, t, a) {
    return t = pa(
      4,
      e.children !== null ? e.children : [],
      e.key,
      t
    ), t.lanes = a, t.stateNode = {
      containerInfo: e.containerInfo,
      pendingChildren: null,
      implementation: e.implementation
    }, t;
  }
  var vf = /* @__PURE__ */ new WeakMap();
  function Ua(e, t) {
    if (typeof e == "object" && e !== null) {
      var a = vf.get(e);
      return a !== void 0 ? a : (t = {
        value: e,
        source: t,
        stack: L(t)
      }, vf.set(e, t), t);
    }
    return {
      value: e,
      source: t,
      stack: L(t)
    };
  }
  var Ys = [], Gs = 0, Fi = null, Bn = 0, qa = [], La = 0, Tl = null, Fa = 1, Pa = "";
  function pl(e, t) {
    Ys[Gs++] = Bn, Ys[Gs++] = Fi, Fi = e, Bn = t;
  }
  function xf(e, t, a) {
    qa[La++] = Fa, qa[La++] = Pa, qa[La++] = Tl, Tl = e;
    var s = Fa;
    e = Pa;
    var n = 32 - de(s) - 1;
    s &= ~(1 << n), a += 1;
    var i = 32 - de(t) + n;
    if (30 < i) {
      var o = n - n % 5;
      i = (s & (1 << o) - 1).toString(32), s >>= o, n -= o, Fa = 1 << 32 - de(t) + n | a << n | s, Pa = i + e;
    } else
      Fa = 1 << i | a << n | s, Pa = e;
  }
  function Pi(e) {
    e.return !== null && (pl(e, 1), xf(e, 1, 0));
  }
  function Vo(e) {
    for (; e === Fi; )
      Fi = Ys[--Gs], Ys[Gs] = null, Bn = Ys[--Gs], Ys[Gs] = null;
    for (; e === Tl; )
      Tl = qa[--La], qa[La] = null, Pa = qa[--La], qa[La] = null, Fa = qa[--La], qa[La] = null;
  }
  function wf(e, t) {
    qa[La++] = Fa, qa[La++] = Pa, qa[La++] = Tl, Fa = t.id, Pa = t.overflow, Tl = e;
  }
  var Kt = null, St = null, et = !1, Ml = null, Ba = !1, Io = Error(u(519));
  function El(e) {
    var t = Error(
      u(
        418,
        1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
        ""
      )
    );
    throw Hn(Ua(t, e)), Io;
  }
  function jf(e) {
    var t = e.stateNode, a = e.type, s = e.memoizedProps;
    switch (t[Jt] = e, t[ha] = s, a) {
      case "dialog":
        nt("cancel", t), nt("close", t);
        break;
      case "iframe":
      case "object":
      case "embed":
        nt("load", t);
        break;
      case "video":
      case "audio":
        for (a = 0; a < oi.length; a++)
          nt(oi[a], t);
        break;
      case "source":
        nt("error", t);
        break;
      case "img":
      case "image":
      case "link":
        nt("error", t), nt("load", t);
        break;
      case "details":
        nt("toggle", t);
        break;
      case "input":
        nt("invalid", t), Ad(
          t,
          s.value,
          s.defaultValue,
          s.checked,
          s.defaultChecked,
          s.type,
          s.name,
          !0
        );
        break;
      case "select":
        nt("invalid", t);
        break;
      case "textarea":
        nt("invalid", t), Dd(t, s.value, s.defaultValue, s.children);
    }
    a = s.children, typeof a != "string" && typeof a != "number" && typeof a != "bigint" || t.textContent === "" + a || s.suppressHydrationWarning === !0 || Yh(t.textContent, a) ? (s.popover != null && (nt("beforetoggle", t), nt("toggle", t)), s.onScroll != null && nt("scroll", t), s.onScrollEnd != null && nt("scrollend", t), s.onClick != null && (t.onclick = Ja), t = !0) : t = !1, t || El(e, !0);
  }
  function ec(e) {
    for (Kt = e.return; Kt; )
      switch (Kt.tag) {
        case 5:
        case 31:
        case 13:
          Ba = !1;
          return;
        case 27:
        case 3:
          Ba = !0;
          return;
        default:
          Kt = Kt.return;
      }
  }
  function Qs(e) {
    if (e !== Kt) return !1;
    if (!et) return ec(e), et = !0, !1;
    var t = e.tag, a;
    if ((a = t !== 3 && t !== 27) && ((a = t === 5) && (a = e.type, a = !(a !== "form" && a !== "button") || bu(e.type, e.memoizedProps)), a = !a), a && St && El(e), ec(e), t === 13) {
      if (e = e.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(u(317));
      St = cp(e);
    } else if (t === 31) {
      if (e = e.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(u(317));
      St = cp(e);
    } else
      t === 27 ? (t = St, Xl(e.type) ? (e = Eu, Eu = null, St = e) : St = t) : St = Kt ? $a(e.stateNode.nextSibling) : null;
    return !0;
  }
  function rs() {
    St = Kt = null, et = !1;
  }
  function Xo() {
    var e = Ml;
    return e !== null && (va === null ? va = e : va.push.apply(
      va,
      e
    ), Ml = null), e;
  }
  function Hn(e) {
    Ml === null ? Ml = [e] : Ml.push(e);
  }
  var Ko = it(null), us = null, yl = null;
  function Al(e, t, a) {
    Le(Ko, t._currentValue), t._currentValue = a;
  }
  function gl(e) {
    e._currentValue = Ko.current, me(Ko);
  }
  function tc(e, t, a) {
    for (; e !== null; ) {
      var s = e.alternate;
      if ((e.childLanes & t) !== t ? (e.childLanes |= t, s !== null && (s.childLanes |= t)) : s !== null && (s.childLanes & t) !== t && (s.childLanes |= t), e === a) break;
      e = e.return;
    }
  }
  function Zo(e, t, a, s) {
    var n = e.child;
    for (n !== null && (n.return = e); n !== null; ) {
      var i = n.dependencies;
      if (i !== null) {
        var o = n.child;
        i = i.firstContext;
        e: for (; i !== null; ) {
          var m = i;
          i = n;
          for (var k = 0; k < t.length; k++)
            if (m.context === t[k]) {
              i.lanes |= a, m = i.alternate, m !== null && (m.lanes |= a), tc(
                i.return,
                a,
                e
              ), s || (o = null);
              break e;
            }
          i = m.next;
        }
      } else if (n.tag === 18) {
        if (o = n.return, o === null) throw Error(u(341));
        o.lanes |= a, i = o.alternate, i !== null && (i.lanes |= a), tc(o, a, e), o = null;
      } else
        n.tag === 13 && n.memoizedState !== null && n.memoizedState.dehydrated === null ? (n.lanes |= a, o = n.alternate, o !== null && (o.lanes |= a), tc(
          n.return,
          a,
          e
        ), o = n.child, o = o !== null ? o.sibling : null) : o = n.child;
      if (o !== null) o.return = n;
      else
        for (o = n; o !== null; ) {
          if (o === e) {
            o = null;
            break;
          }
          if (n = o.sibling, n !== null) {
            n.return = o.return, o = n;
            break;
          }
          o = o.return;
        }
      n = o;
    }
  }
  function ds(e, t, a, s) {
    e = null;
    for (var n = t, i = !1; n !== null; ) {
      if (!i) {
        if ((n.flags & 524288) !== 0) i = !0;
        else if ((n.flags & 262144) !== 0) break;
      }
      if (n.tag === 10) {
        var o = n.alternate;
        if (o === null) throw Error(u(387));
        if (o = o.memoizedProps, o !== null) {
          var m = n.type;
          Sa(n.pendingProps.value, o.value) || (e !== null ? e.push(m) : e = [m]);
        }
      } else if (n === _t.current) {
        if (o = n.alternate, o === null) throw Error(u(387));
        o.memoizedState.memoizedState !== n.memoizedState.memoizedState && (e !== null ? e.push(yn) : e = [yn]);
      }
      n = n.return;
    }
    return e !== null && Zo(
      t,
      e,
      a,
      s
    ), t.flags |= 262144, e !== null;
  }
  function ac(e) {
    for (e = e.firstContext; e !== null; ) {
      if (!Sa(
        e.context._currentValue,
        e.memoizedValue
      ))
        return !0;
      e = e.next;
    }
    return !1;
  }
  function fs(e) {
    us = e, yl = null, e = e.dependencies, e !== null && (e.firstContext = null);
  }
  function Ft(e) {
    return bf(us, e);
  }
  function lc(e, t) {
    return us === null && fs(e), bf(e, t);
  }
  function bf(e, t) {
    var a = t._currentValue;
    if (t = { context: t, memoizedValue: a, next: null }, yl === null) {
      if (e === null) throw Error(u(308));
      yl = t, e.dependencies = { lanes: 0, firstContext: t }, e.flags |= 524288;
    } else yl = yl.next = t;
    return a;
  }
  var tv = typeof AbortController < "u" ? AbortController : function() {
    var e = [], t = this.signal = {
      aborted: !1,
      addEventListener: function(a, s) {
        e.push(s);
      }
    };
    this.abort = function() {
      t.aborted = !0, e.forEach(function(a) {
        return a();
      });
    };
  }, av = c.unstable_scheduleCallback, lv = c.unstable_NormalPriority, Bt = {
    $$typeof: Y,
    Consumer: null,
    Provider: null,
    _currentValue: null,
    _currentValue2: null,
    _threadCount: 0
  };
  function Wo() {
    return {
      controller: new tv(),
      data: /* @__PURE__ */ new Map(),
      refCount: 0
    };
  }
  function $n(e) {
    e.refCount--, e.refCount === 0 && av(lv, function() {
      e.controller.abort();
    });
  }
  function Nf(e, t) {
    if ((e.pendingLanes & 4194048) !== 0) {
      var a = e.transitionTypes;
      for (a === null && (a = e.transitionTypes = []), e = 0; e < t.length; e++) {
        var s = t[e];
        a.indexOf(s) === -1 && a.push(s);
      }
    }
  }
  var Yn = null;
  function sv(e) {
    var t = e.transitionTypes;
    return e.transitionTypes = null, t;
  }
  var Gn = null, Jo = 0, ms = 0, Vs = null;
  function nv(e, t) {
    if (Gn === null) {
      var a = Gn = [];
      Jo = 0, ms = mu(), Vs = {
        status: "pending",
        value: void 0,
        then: function(s) {
          a.push(s);
        }
      };
    }
    return Jo++, t.then(Sf, Sf), t;
  }
  function Sf() {
    if (--Jo === 0 && (Yn = null, Gn !== null)) {
      Vs !== null && (Vs.status = "fulfilled");
      var e = Gn;
      Gn = null, ms = 0, Vs = null;
      for (var t = 0; t < e.length; t++) (0, e[t])();
    }
  }
  function iv(e, t) {
    var a = [], s = {
      status: "pending",
      value: null,
      reason: null,
      then: function(n) {
        a.push(n);
      }
    };
    return e.then(
      function() {
        s.status = "fulfilled", s.value = t;
        for (var n = 0; n < a.length; n++) (0, a[n])(t);
      },
      function(n) {
        for (s.status = "rejected", s.reason = n, n = 0; n < a.length; n++)
          (0, a[n])(void 0);
      }
    ), s;
  }
  var Cf = oe.S;
  oe.S = function(e, t) {
    if (gh = lt(), typeof t == "object" && t !== null && typeof t.then == "function" && nv(e, t), Yn !== null)
      for (var a = un; a !== null; )
        Nf(a, Yn), a = a.next;
    if (a = e.types, a !== null) {
      for (var s = un; s !== null; )
        Nf(s, a), s = s.next;
      if (ms !== 0) {
        s = Yn, s === null && (s = Yn = []);
        for (var n = 0; n < a.length; n++) {
          var i = a[n];
          s.indexOf(i) === -1 && s.push(i);
        }
      }
    }
    Cf !== null && Cf(e, t);
  };
  var hs = it(null);
  function Fo() {
    var e = hs.current;
    return e !== null ? e : jt.pooledCache;
  }
  function sc(e, t) {
    t === null ? Le(hs, hs.current) : Le(hs, t.pool);
  }
  function kf() {
    var e = Fo();
    return e === null ? null : { parent: Bt._currentValue, pool: e };
  }
  var Is = Error(u(460)), Po = Error(u(474)), nc = Error(u(542)), ic = { then: function() {
  } };
  function zf(e) {
    return e = e.status, e === "fulfilled" || e === "rejected";
  }
  function _f(e, t, a) {
    switch (a = e[a], a === void 0 ? e.push(t) : a !== t && (t.then(Ja, Ja), t = a), t.status) {
      case "fulfilled":
        return t.value;
      case "rejected":
        throw e = t.reason, Mf(e), e === void 0 && !("reason" in t) ? Error(u(600)) : e;
      default:
        if (typeof t.status == "string") t.then(Ja, Ja);
        else {
          if (e = jt, e !== null && 100 < e.shellSuspendCounter)
            throw Error(u(482));
          e = t, e.status = "pending", e.then(
            function(s) {
              if (t.status === "pending") {
                var n = t;
                n.status = "fulfilled", n.value = s;
              }
            },
            function(s) {
              if (t.status === "pending") {
                var n = t;
                n.status = "rejected", n.reason = s;
              }
            }
          );
        }
        switch (t.status) {
          case "fulfilled":
            return t.value;
          case "rejected":
            throw e = t.reason, Mf(e), e;
        }
        throw ys = t, Is;
    }
  }
  function ps(e) {
    try {
      var t = e._init;
      return t(e._payload);
    } catch (a) {
      throw a !== null && typeof a == "object" && typeof a.then == "function" ? (ys = a, Is) : a;
    }
  }
  var ys = null;
  function Tf() {
    if (ys === null) throw Error(u(459));
    var e = ys;
    return ys = null, e;
  }
  function Mf(e) {
    if (e === Is || e === nc)
      throw Error(u(483));
  }
  var Xs = null, Qn = 0;
  function cc(e) {
    var t = Qn;
    return Qn += 1, Xs === null && (Xs = []), _f(Xs, e, t);
  }
  function Ol(e, t) {
    t = t.props.ref, e.ref = t !== void 0 ? t : null;
  }
  function oc(e, t) {
    throw t.$$typeof === ee ? Error(u(525)) : (e = Object.prototype.toString.call(t), Error(
      u(
        31,
        e === "[object Object]" ? "object with keys {" + Object.keys(t).join(", ") + "}" : e
      )
    ));
  }
  function Ef(e) {
    function t(X, B) {
      if (e) {
        var F = X.deletions;
        F === null ? (X.deletions = [B], X.flags |= 16) : F.push(B);
      }
    }
    function a(X, B) {
      if (!e) return null;
      for (; B !== null; )
        t(X, B), B = B.sibling;
      return null;
    }
    function s(X) {
      for (var B = /* @__PURE__ */ new Map(); X !== null; )
        X.key === null ? B.set(X.index, X) : B.set(X.key, X), X = X.sibling;
      return B;
    }
    function n(X, B) {
      return X = hl(X, B), X.index = 0, X.sibling = null, X;
    }
    function i(X, B, F) {
      return X.index = F, e ? (F = X.alternate, F !== null ? (F = F.index, F < B ? (X.flags |= 2, B) : F) : (X.flags |= 134217730, B)) : (X.flags |= 1048576, B);
    }
    function o(X) {
      return e && X.alternate === null && (X.flags |= 134217730), X;
    }
    function m(X, B, F, he) {
      return B === null || B.tag !== 6 ? (B = Go(F, X.mode, he), B.return = X, B) : (B = n(B, F), B.return = X, B);
    }
    function k(X, B, F, he) {
      var Ue = F.type;
      return Ue === ze ? (X = se(
        X,
        B,
        F.props.children,
        he,
        F.key
      ), Ol(X, F), X) : B !== null && (B.elementType === Ue || typeof Ue == "object" && Ue !== null && Ue.$$typeof === W && ps(Ue) === B.type) ? (B = n(B, F.props), Ol(B, F), B.return = X, B) : (B = Ji(
        F.type,
        F.key,
        F.props,
        null,
        X.mode,
        he
      ), Ol(B, F), B.return = X, B);
    }
    function K(X, B, F, he) {
      return B === null || B.tag !== 4 || B.stateNode.containerInfo !== F.containerInfo || B.stateNode.implementation !== F.implementation ? (B = Qo(F, X.mode, he), B.return = X, B) : (B = n(B, F.children || []), B.return = X, B);
    }
    function se(X, B, F, he, Ue) {
      return B === null || B.tag !== 7 ? (B = os(
        F,
        X.mode,
        he,
        Ue
      ), B.return = X, B) : (B = n(B, F), B.return = X, B);
    }
    function ye(X, B, F) {
      if (typeof B == "string" && B !== "" || typeof B == "number" || typeof B == "bigint")
        return B = Go(
          "" + B,
          X.mode,
          F
        ), B.return = X, B;
      if (typeof B == "object" && B !== null) {
        switch (B.$$typeof) {
          case ge:
            return F = Ji(
              B.type,
              B.key,
              B.props,
              null,
              X.mode,
              F
            ), Ol(F, B), F.return = X, F;
          case xe:
            return B = Qo(
              B,
              X.mode,
              F
            ), B.return = X, B;
          case W:
            return B = ps(B), ye(X, B, F);
        }
        if (Oe(B) || Z(B))
          return B = os(
            B,
            X.mode,
            F,
            null
          ), B.return = X, B;
        if (typeof B.then == "function")
          return ye(X, cc(B), F);
        if (B.$$typeof === Y)
          return ye(
            X,
            lc(X, B),
            F
          );
        oc(X, B);
      }
      return null;
    }
    function V(X, B, F, he) {
      var Ue = B !== null ? B.key : null;
      if (typeof F == "string" && F !== "" || typeof F == "number" || typeof F == "bigint")
        return Ue !== null ? null : m(X, B, "" + F, he);
      if (typeof F == "object" && F !== null) {
        switch (F.$$typeof) {
          case ge:
            return F.key === Ue ? k(X, B, F, he) : null;
          case xe:
            return F.key === Ue ? K(X, B, F, he) : null;
          case W:
            return F = ps(F), V(X, B, F, he);
        }
        if (Oe(F) || Z(F))
          return Ue !== null ? null : se(X, B, F, he, null);
        if (typeof F.then == "function")
          return V(
            X,
            B,
            cc(F),
            he
          );
        if (F.$$typeof === Y)
          return V(
            X,
            B,
            lc(X, F),
            he
          );
        oc(X, F);
      }
      return null;
    }
    function te(X, B, F, he, Ue) {
      if (typeof he == "string" && he !== "" || typeof he == "number" || typeof he == "bigint")
        return X = X.get(F) || null, m(B, X, "" + he, Ue);
      if (typeof he == "object" && he !== null) {
        switch (he.$$typeof) {
          case ge:
            return X = X.get(
              he.key === null ? F : he.key
            ) || null, k(B, X, he, Ue);
          case xe:
            return X = X.get(
              he.key === null ? F : he.key
            ) || null, K(B, X, he, Ue);
          case W:
            return he = ps(he), te(
              X,
              B,
              F,
              he,
              Ue
            );
        }
        if (Oe(he) || Z(he))
          return X = X.get(F) || null, se(B, X, he, Ue, null);
        if (typeof he.then == "function")
          return te(
            X,
            B,
            F,
            cc(he),
            Ue
          );
        if (he.$$typeof === Y)
          return te(
            X,
            B,
            F,
            lc(B, he),
            Ue
          );
        oc(B, he);
      }
      return null;
    }
    function Te(X, B, F, he) {
      for (var Ue = null, ot = null, Ge = B, Xe = B = 0, Yt = null; Ge !== null && Xe < F.length; Xe++) {
        Ge.index > Xe ? (Yt = Ge, Ge = null) : Yt = Ge.sibling;
        var ut = V(
          X,
          Ge,
          F[Xe],
          he
        );
        if (ut === null) {
          Ge === null && (Ge = Yt);
          break;
        }
        e && Ge && ut.alternate === null && t(X, Ge), B = i(ut, B, Xe), ot === null ? Ue = ut : ot.sibling = ut, ot = ut, Ge = Yt;
      }
      if (Xe === F.length)
        return a(X, Ge), et && pl(X, Xe), Ue;
      if (Ge === null) {
        for (; Xe < F.length; Xe++)
          Ge = ye(X, F[Xe], he), Ge !== null && (B = i(
            Ge,
            B,
            Xe
          ), ot === null ? Ue = Ge : ot.sibling = Ge, ot = Ge);
        return et && pl(X, Xe), Ue;
      }
      for (Ge = s(Ge); Xe < F.length; Xe++)
        Yt = te(
          Ge,
          X,
          Xe,
          F[Xe],
          he
        ), Yt !== null && (e && (ut = Yt.alternate, ut !== null && Ge.delete(ut.key === null ? Xe : ut.key)), B = i(
          Yt,
          B,
          Xe
        ), ot === null ? Ue = Yt : ot.sibling = Yt, ot = Yt);
      return e && Ge.forEach(function(Fl) {
        return t(X, Fl);
      }), et && pl(X, Xe), Ue;
    }
    function He(X, B, F, he) {
      if (F == null) throw Error(u(151));
      for (var Ue = null, ot = null, Ge = B, Xe = B = 0, Yt = null, ut = F.next(); Ge !== null && !ut.done; Xe++, ut = F.next()) {
        Ge.index > Xe ? (Yt = Ge, Ge = null) : Yt = Ge.sibling;
        var Fl = V(X, Ge, ut.value, he);
        if (Fl === null) {
          Ge === null && (Ge = Yt);
          break;
        }
        e && Ge && Fl.alternate === null && t(X, Ge), B = i(Fl, B, Xe), ot === null ? Ue = Fl : ot.sibling = Fl, ot = Fl, Ge = Yt;
      }
      if (ut.done)
        return a(X, Ge), et && pl(X, Xe), Ue;
      if (Ge === null) {
        for (; !ut.done; Xe++, ut = F.next())
          ut = ye(X, ut.value, he), ut !== null && (B = i(ut, B, Xe), ot === null ? Ue = ut : ot.sibling = ut, ot = ut);
        return et && pl(X, Xe), Ue;
      }
      for (Ge = s(Ge); !ut.done; Xe++, ut = F.next())
        ut = te(Ge, X, Xe, ut.value, he), ut !== null && (e && (Yt = ut.alternate, Yt !== null && Ge.delete(
          Yt.key === null ? Xe : Yt.key
        )), B = i(ut, B, Xe), ot === null ? Ue = ut : ot.sibling = ut, ot = ut);
      return e && Ge.forEach(function(Hx) {
        return t(X, Hx);
      }), et && pl(X, Xe), Ue;
    }
    function Fe(X, B, F, he) {
      if (typeof F == "object" && F !== null && F.type === ze && F.key === null && F.props.ref === void 0 && (F = F.props.children), typeof F == "object" && F !== null) {
        switch (F.$$typeof) {
          case ge:
            e: {
              for (var Ue = F.key; B !== null; ) {
                if (B.key === Ue) {
                  if (Ue = F.type, Ue === ze) {
                    if (B.tag === 7) {
                      a(
                        X,
                        B.sibling
                      ), he = n(
                        B,
                        F.props.children
                      ), Ol(he, F), he.return = X, X = he;
                      break e;
                    }
                  } else if (B.elementType === Ue || typeof Ue == "object" && Ue !== null && Ue.$$typeof === W && ps(Ue) === B.type) {
                    a(
                      X,
                      B.sibling
                    ), he = n(B, F.props), Ol(he, F), he.return = X, X = he;
                    break e;
                  }
                  a(X, B);
                  break;
                } else t(X, B);
                B = B.sibling;
              }
              F.type === ze ? (he = os(
                F.props.children,
                X.mode,
                he,
                F.key
              ), Ol(he, F), he.return = X, X = he) : (he = Ji(
                F.type,
                F.key,
                F.props,
                null,
                X.mode,
                he
              ), Ol(he, F), he.return = X, X = he);
            }
            return o(X);
          case xe:
            e: {
              for (Ue = F.key; B !== null; ) {
                if (B.key === Ue)
                  if (B.tag === 4 && B.stateNode.containerInfo === F.containerInfo && B.stateNode.implementation === F.implementation) {
                    a(
                      X,
                      B.sibling
                    ), he = n(B, F.children || []), he.return = X, X = he;
                    break e;
                  } else {
                    a(X, B);
                    break;
                  }
                else t(X, B);
                B = B.sibling;
              }
              he = Qo(F, X.mode, he), he.return = X, X = he;
            }
            return o(X);
          case W:
            return F = ps(F), Fe(
              X,
              B,
              F,
              he
            );
        }
        if (Oe(F))
          return Te(
            X,
            B,
            F,
            he
          );
        if (Z(F)) {
          if (Ue = Z(F), typeof Ue != "function") throw Error(u(150));
          return F = Ue.call(F), He(
            X,
            B,
            F,
            he
          );
        }
        if (typeof F.then == "function")
          return Fe(
            X,
            B,
            cc(F),
            he
          );
        if (F.$$typeof === Y)
          return Fe(
            X,
            B,
            lc(X, F),
            he
          );
        oc(X, F);
      }
      return typeof F == "string" && F !== "" || typeof F == "number" || typeof F == "bigint" ? (F = "" + F, B !== null && B.tag === 6 ? (a(X, B.sibling), he = n(B, F), he.return = X, X = he) : (a(X, B), he = Go(F, X.mode, he), he.return = X, X = he), o(X)) : a(X, B);
    }
    return function(X, B, F, he) {
      try {
        Qn = 0;
        var Ue = Fe(
          X,
          B,
          F,
          he
        );
        return Xs = null, Ue;
      } catch (Ge) {
        if (Ge === Is || Ge === nc) throw Ge;
        var ot = pa(29, Ge, null, X.mode);
        return ot.lanes = he, ot.return = X, ot;
      } finally {
      }
    };
  }
  var gs = Ef(!0), Af = Ef(!1), Dl = !1;
  function er(e) {
    e.updateQueue = {
      baseState: e.memoizedState,
      firstBaseUpdate: null,
      lastBaseUpdate: null,
      shared: { pending: null, lanes: 0, hiddenCallbacks: null },
      callbacks: null
    };
  }
  function tr(e, t) {
    e = e.updateQueue, t.updateQueue === e && (t.updateQueue = {
      baseState: e.baseState,
      firstBaseUpdate: e.firstBaseUpdate,
      lastBaseUpdate: e.lastBaseUpdate,
      shared: e.shared,
      callbacks: null
    });
  }
  function Rl(e) {
    return { lane: e, tag: 0, payload: null, callback: null, next: null };
  }
  function Ul(e, t, a) {
    var s = e.updateQueue;
    if (s === null) return null;
    if (s = s.shared, (ft & 2) !== 0) {
      var n = s.pending;
      return n === null ? t.next = t : (t.next = n.next, n.next = t), s.pending = t, t = Wi(e), pf(e, null, a), t;
    }
    return Zi(e, s, t, a), Wi(e);
  }
  function Vn(e, t, a) {
    if (t = t.updateQueue, t !== null && (t = t.shared, (a & 4194048) !== 0)) {
      var s = t.lanes;
      s &= e.pendingLanes, a |= s, t.lanes = a, ve(e, a);
    }
  }
  function ar(e, t) {
    var a = e.updateQueue, s = e.alternate;
    if (s !== null && (s = s.updateQueue, a === s)) {
      var n = null, i = null;
      if (a = a.firstBaseUpdate, a !== null) {
        do {
          var o = {
            lane: a.lane,
            tag: a.tag,
            payload: a.payload,
            callback: null,
            next: null
          };
          i === null ? n = i = o : i = i.next = o, a = a.next;
        } while (a !== null);
        i === null ? n = i = t : i = i.next = t;
      } else n = i = t;
      a = {
        baseState: s.baseState,
        firstBaseUpdate: n,
        lastBaseUpdate: i,
        shared: s.shared,
        callbacks: s.callbacks
      }, e.updateQueue = a;
      return;
    }
    e = a.lastBaseUpdate, e === null ? a.firstBaseUpdate = t : e.next = t, a.lastBaseUpdate = t;
  }
  var lr = !1;
  function In() {
    if (lr) {
      var e = Vs;
      if (e !== null) throw e;
    }
  }
  function Xn(e, t, a, s) {
    lr = !1;
    var n = e.updateQueue;
    Dl = !1;
    var i = n.firstBaseUpdate, o = n.lastBaseUpdate, m = n.shared.pending;
    if (m !== null) {
      n.shared.pending = null;
      var k = m, K = k.next;
      k.next = null, o === null ? i = K : o.next = K, o = k;
      var se = e.alternate;
      se !== null && (se = se.updateQueue, m = se.lastBaseUpdate, m !== o && (m === null ? se.firstBaseUpdate = K : m.next = K, se.lastBaseUpdate = k));
    }
    if (i !== null) {
      var ye = n.baseState;
      o = 0, se = K = k = null, m = i;
      do {
        var V = m.lane & -536870913, te = V !== m.lane;
        if (te ? (ct & V) === V : (s & V) === V) {
          V !== 0 && V === ms && (lr = !0), se !== null && (se = se.next = {
            lane: 0,
            tag: m.tag,
            payload: m.payload,
            callback: null,
            next: null
          });
          e: {
            var Te = e, He = m;
            V = t;
            var Fe = a;
            switch (He.tag) {
              case 1:
                if (Te = He.payload, typeof Te == "function") {
                  ye = Te.call(Fe, ye, V);
                  break e;
                }
                ye = Te;
                break e;
              case 3:
                Te.flags = Te.flags & -65537 | 128;
              case 0:
                if (Te = He.payload, V = typeof Te == "function" ? Te.call(Fe, ye, V) : Te, V == null) break e;
                ye = _({}, ye, V);
                break e;
              case 2:
                Dl = !0;
            }
          }
          V = m.callback, V !== null && (e.flags |= 64, te && (e.flags |= 8192), te = n.callbacks, te === null ? n.callbacks = [V] : te.push(V));
        } else
          te = {
            lane: V,
            tag: m.tag,
            payload: m.payload,
            callback: m.callback,
            next: null
          }, se === null ? (K = se = te, k = ye) : se = se.next = te, o |= V;
        if (m = m.next, m === null) {
          if (m = n.shared.pending, m === null)
            break;
          te = m, m = te.next, te.next = null, n.lastBaseUpdate = te, n.shared.pending = null;
        }
      } while (!0);
      se === null && (k = ye), n.baseState = k, n.firstBaseUpdate = K, n.lastBaseUpdate = se, i === null && (n.shared.lanes = 0), Gl |= o, e.lanes = o, e.memoizedState = ye;
    }
  }
  function Of(e, t) {
    if (typeof e != "function")
      throw Error(u(191, e));
    e.call(t);
  }
  function Df(e, t) {
    var a = e.callbacks;
    if (a !== null)
      for (e.callbacks = null, e = 0; e < a.length; e++)
        Of(a[e], t);
  }
  var ql = it(null), rc = it(0);
  function Rf(e, t) {
    e = bl, Le(rc, e), Le(ql, t), bl = e | t.baseLanes;
  }
  function sr() {
    Le(rc, bl), Le(ql, ql.current);
  }
  function nr() {
    bl = rc.current, me(ql), me(rc);
  }
  var Pt = it(null), na = null;
  function Ll(e) {
    var t = e.alternate;
    Le(ea, ea.current & 1), Le(Pt, e), na === null && (t === null || ql.current !== null || t.memoizedState !== null) && (na = e);
  }
  function ir(e) {
    Le(ea, ea.current), Le(Pt, e), na === null && (na = e);
  }
  function Uf(e) {
    e.tag === 22 ? (Le(ea, ea.current), Le(Pt, e), na === null && (na = e)) : Bl();
  }
  function Bl() {
    Le(ea, ea.current), Le(Pt, Pt.current);
  }
  function Ca(e) {
    me(Pt), na === e && (na = null), me(ea);
  }
  var ea = it(0);
  function Kn(e, t) {
    Le(Pt, Pt.current), Le(ea, t);
  }
  function cr(e) {
    me(ea), me(Pt), na === e && (na = null);
  }
  function uc(e) {
    for (var t = e; t !== null; ) {
      if (t.tag === 13) {
        var a = t.memoizedState;
        if (a !== null && (a = a.dehydrated, a === null || Tu(a) || Mu(a)))
          return t;
      } else if (t.tag === 19 && t.memoizedProps.revealOrder !== "independent") {
        if ((t.flags & 128) !== 0) return t;
      } else if (t.child !== null) {
        t.child.return = t, t = t.child;
        continue;
      }
      if (t === e) break;
      for (; t.sibling === null; ) {
        if (t.return === null || t.return === e) return null;
        t = t.return;
      }
      t.sibling.return = t.return, t = t.sibling;
    }
    return null;
  }
  var vl = 0, Je = null, vt = null, Ht = null, dc = !1, Ks = !1, vs = !1, fc = 0, Zn = 0, Zs = null, cv = 0;
  function At() {
    throw Error(u(321));
  }
  function or(e, t) {
    if (t === null) return !1;
    for (var a = 0; a < t.length && a < e.length; a++)
      if (!Sa(e[a], t[a])) return !1;
    return !0;
  }
  function rr(e, t, a, s, n, i) {
    return vl = i, Je = t, t.memoizedState = null, t.updateQueue = null, t.lanes = 0, oe.H = e === null || e.memoizedState === null ? xm : wm, vs = !1, i = a(s, n), vs = !1, Ks && (i = Lf(
      t,
      a,
      s,
      n
    )), qf(e), i;
  }
  function qf(e) {
    oe.H = xc;
    var t = vt !== null && vt.next !== null;
    if (vl = 0, Ht = vt = Je = null, dc = !1, Zn = 0, Zs = null, t) throw Error(u(300));
    e === null || $t || (e = e.dependencies, e !== null && ac(e) && ($t = !0));
  }
  function Lf(e, t, a, s) {
    Je = e;
    var n = 0;
    do {
      if (Ks && (Zs = null), Zn = 0, Ks = !1, 25 <= n) throw Error(u(301));
      if (n += 1, Ht = vt = null, e.updateQueue != null) {
        var i = e.updateQueue;
        i.lastEffect = null, i.events = null, i.stores = null, i.memoCache != null && (i.memoCache.index = 0);
      }
      oe.H = pv, i = t(a, s);
    } while (Ks);
    return i;
  }
  function ov() {
    var e = oe.H, t = e.useState()[0];
    return t = typeof t.then == "function" ? Wn(t) : t, e = e.useState()[0], (vt !== null ? vt.memoizedState : null) !== e && (Je.flags |= 1024), t;
  }
  function ur() {
    var e = fc !== 0;
    return fc = 0, e;
  }
  function dr(e, t, a) {
    t.updateQueue = e.updateQueue, t.flags &= -2053, e.lanes &= ~a;
  }
  function fr(e) {
    if (dc) {
      for (e = e.memoizedState; e !== null; ) {
        var t = e.queue;
        t !== null && (t.pending = null), e = e.next;
      }
      dc = !1;
    }
    vl = 0, Ht = vt = Je = null, Ks = !1, Zn = fc = 0, Zs = null;
  }
  function ra() {
    var e = {
      memoizedState: null,
      baseState: null,
      baseQueue: null,
      queue: null,
      next: null
    };
    return Ht === null ? Je.memoizedState = Ht = e : Ht = Ht.next = e, Ht;
  }
  function Ut() {
    if (vt === null) {
      var e = Je.alternate;
      e = e !== null ? e.memoizedState : null;
    } else e = vt.next;
    var t = Ht === null ? Je.memoizedState : Ht.next;
    if (t !== null)
      Ht = t, vt = e;
    else {
      if (e === null)
        throw Je.alternate === null ? Error(u(467)) : Error(u(310));
      vt = e, e = {
        memoizedState: vt.memoizedState,
        baseState: vt.baseState,
        baseQueue: vt.baseQueue,
        queue: vt.queue,
        next: null
      }, Ht === null ? Je.memoizedState = Ht = e : Ht = Ht.next = e;
    }
    return Ht;
  }
  function mc() {
    return { lastEffect: null, events: null, stores: null, memoCache: null };
  }
  function Wn(e) {
    var t = Zn;
    return Zn += 1, Zs === null && (Zs = []), e = _f(Zs, e, t), t = Je, (Ht === null ? t.memoizedState : Ht.next) === null && (t = t.alternate, oe.H = t === null || t.memoizedState === null ? xm : wm), e;
  }
  function hc(e) {
    if (e !== null && typeof e == "object") {
      if (typeof e.then == "function") return Wn(e);
      if (e.$$typeof === ie) return;
      if (e.$$typeof === Y) return Ft(e);
    }
    throw Error(u(438, String(e)));
  }
  function mr(e) {
    var t = null, a = Je.updateQueue;
    if (a !== null && (t = a.memoCache), t == null) {
      var s = Je.alternate;
      s !== null && (s = s.updateQueue, s !== null && (s = s.memoCache, s != null && (t = {
        data: s.data.map(function(n) {
          return n.slice();
        }),
        index: 0
      })));
    }
    if (t == null && (t = { data: [], index: 0 }), a === null && (a = mc(), Je.updateQueue = a), a.memoCache = t, a = t.data[t.index], a === void 0)
      for (a = t.data[t.index] = Array(e), s = 0; s < e; s++)
        a[s] = Se;
    return t.index++, a;
  }
  function xl(e, t) {
    return typeof t == "function" ? t(e) : t;
  }
  function pc(e) {
    var t = Ut();
    return hr(t, vt, e);
  }
  function hr(e, t, a) {
    var s = e.queue;
    if (s === null) throw Error(u(311));
    s.lastRenderedReducer = a;
    var n = e.baseQueue, i = s.pending;
    if (i !== null) {
      if (n !== null) {
        var o = n.next;
        n.next = i.next, i.next = o;
      }
      t.baseQueue = n = i, s.pending = null;
    }
    if (i = e.baseState, n === null) e.memoizedState = i;
    else {
      t = n.next;
      var m = o = null, k = null, K = t, se = !1;
      do {
        var ye = K.lane & -536870913;
        if (ye !== K.lane ? (ct & ye) === ye : (vl & ye) === ye) {
          var V = K.revertLane;
          if (V === 0)
            k !== null && (k = k.next = {
              lane: 0,
              revertLane: 0,
              gesture: null,
              action: K.action,
              hasEagerState: K.hasEagerState,
              eagerState: K.eagerState,
              next: null
            }), ye === ms && (se = !0);
          else if ((vl & V) === V) {
            K = K.next, V === ms && (se = !0);
            continue;
          } else
            ye = {
              lane: 0,
              revertLane: K.revertLane,
              gesture: null,
              action: K.action,
              hasEagerState: K.hasEagerState,
              eagerState: K.eagerState,
              next: null
            }, k === null ? (m = k = ye, o = i) : k = k.next = ye, Je.lanes |= V, Gl |= V;
          ye = K.action, vs && a(i, ye), i = K.hasEagerState ? K.eagerState : a(i, ye);
        } else
          V = {
            lane: ye,
            revertLane: K.revertLane,
            gesture: K.gesture,
            action: K.action,
            hasEagerState: K.hasEagerState,
            eagerState: K.eagerState,
            next: null
          }, k === null ? (m = k = V, o = i) : k = k.next = V, Je.lanes |= ye, Gl |= ye;
        K = K.next;
      } while (K !== null && K !== t);
      if (k === null ? o = i : k.next = m, !Sa(i, e.memoizedState) && ($t = !0, se && (a = Vs, a !== null)))
        throw a;
      e.memoizedState = i, e.baseState = o, e.baseQueue = k, s.lastRenderedState = i;
    }
    return n === null && (s.lanes = 0), [e.memoizedState, s.dispatch];
  }
  function pr(e) {
    var t = Ut(), a = t.queue;
    if (a === null) throw Error(u(311));
    a.lastRenderedReducer = e;
    var s = a.dispatch, n = a.pending, i = t.memoizedState;
    if (n !== null) {
      a.pending = null;
      var o = n = n.next;
      do
        i = e(i, o.action), o = o.next;
      while (o !== n);
      Sa(i, t.memoizedState) || ($t = !0), t.memoizedState = i, t.baseQueue === null && (t.baseState = i), a.lastRenderedState = i;
    }
    return [i, s];
  }
  function Bf(e, t, a) {
    var s = Je, n = Ut(), i = et;
    if (i) {
      if (a === void 0) throw Error(u(407));
      a = a();
    } else a = t();
    var o = !Sa(
      (vt || n).memoizedState,
      a
    );
    if (o && (n.memoizedState = a, $t = !0), n = n.queue, vr(Yf.bind(null, s, n, e), [
      e
    ]), e = n.getSnapshot !== t || o || Ht !== null && (Ht.memoizedState.tag & 1) !== 0, Ws(
      e ? 9 : 8,
      { destroy: void 0 },
      $f.bind(null, s, n, a, t),
      null
    ), e) {
      if (s.flags |= 2048, jt === null) throw Error(u(349));
      i || (vl & 127) !== 0 || Hf(s, t, a);
    }
    return a;
  }
  function Hf(e, t, a) {
    e.flags |= 16384, e = { getSnapshot: t, value: a }, t = Je.updateQueue, t === null ? (t = mc(), Je.updateQueue = t, t.stores = [e]) : (a = t.stores, a === null ? t.stores = [e] : a.push(e));
  }
  function $f(e, t, a, s) {
    t.value = a, t.getSnapshot = s, Gf(t) && Qf(e);
  }
  function Yf(e, t, a) {
    return a(function() {
      Gf(t) && Qf(e);
    });
  }
  function Gf(e) {
    var t = e.getSnapshot;
    e = e.value;
    try {
      var a = t();
      return !Sa(e, a);
    } catch {
      return !0;
    }
  }
  function Qf(e) {
    var t = cs(e, 2);
    t !== null && xa(t, e, 2);
  }
  function yr(e) {
    var t = ra();
    if (typeof e == "function") {
      var a = e;
      if (e = a(), vs) {
        D(!0);
        try {
          a();
        } finally {
          D(!1);
        }
      }
    }
    return t.memoizedState = t.baseState = e, t.queue = {
      pending: null,
      lanes: 0,
      dispatch: null,
      lastRenderedReducer: xl,
      lastRenderedState: e
    }, t;
  }
  function Vf(e, t, a, s) {
    return e.baseState = a, hr(
      e,
      vt,
      typeof s == "function" ? s : xl
    );
  }
  function rv(e, t, a, s, n) {
    if (vc(e)) throw Error(u(485));
    if (e = t.action, e !== null) {
      var i = {
        payload: n,
        action: e,
        next: null,
        isTransition: !0,
        status: "pending",
        value: null,
        reason: null,
        listeners: [],
        then: function(o) {
          i.listeners.push(o);
        }
      };
      oe.T !== null ? a(!0) : i.isTransition = !1, s(i), a = t.pending, a === null ? (i.next = t.pending = i, If(t, i)) : (i.next = a.next, t.pending = a.next = i);
    }
  }
  function If(e, t) {
    var a = t.action, s = t.payload, n = e.state;
    if (t.isTransition) {
      var i = oe.T, o = {};
      o.types = i !== null ? i.types : null, oe.T = o;
      try {
        var m = a(n, s), k = oe.S;
        k !== null && k(o, m), Xf(e, t, m);
      } catch (K) {
        gr(e, t, K);
      } finally {
        i !== null && o.types !== null && (i.types = o.types), oe.T = i;
      }
    } else
      try {
        i = a(n, s), Xf(e, t, i);
      } catch (K) {
        gr(e, t, K);
      }
  }
  function Xf(e, t, a) {
    a !== null && typeof a == "object" && typeof a.then == "function" ? a.then(
      function(s) {
        Kf(e, t, s);
      },
      function(s) {
        return gr(e, t, s);
      }
    ) : Kf(e, t, a);
  }
  function Kf(e, t, a) {
    t.status = "fulfilled", t.value = a, Zf(t), e.state = a, t = e.pending, t !== null && (a = t.next, a === t ? e.pending = null : (a = a.next, t.next = a, If(e, a)));
  }
  function gr(e, t, a) {
    var s = e.pending;
    if (e.pending = null, s !== null) {
      s = s.next;
      do
        t.status = "rejected", t.reason = a, Zf(t), t = t.next;
      while (t !== s);
    }
    e.action = null;
  }
  function Zf(e) {
    e = e.listeners;
    for (var t = 0; t < e.length; t++) (0, e[t])();
  }
  function Wf(e, t) {
    return t;
  }
  function Jf(e, t) {
    if (et) {
      var a = jt.formState;
      if (a !== null) {
        e: {
          var s = Je;
          if (et) {
            if (St) {
              t: {
                for (var n = St, i = Ba; n.nodeType !== 8; ) {
                  if (!i) {
                    n = null;
                    break t;
                  }
                  if (n = $a(
                    n.nextSibling
                  ), n === null) {
                    n = null;
                    break t;
                  }
                }
                i = n.data, n = i === "F!" || i === "F" ? n : null;
              }
              if (n) {
                St = $a(
                  n.nextSibling
                ), s = n.data === "F!";
                break e;
              }
            }
            El(s);
          }
          s = !1;
        }
        s && (t = a[0]);
      }
    }
    return a = ra(), a.memoizedState = a.baseState = t, s = {
      pending: null,
      lanes: 0,
      dispatch: null,
      lastRenderedReducer: Wf,
      lastRenderedState: t
    }, a.queue = s, a = ym.bind(
      null,
      Je,
      s
    ), s.dispatch = a, s = yr(!1), i = Nr.bind(
      null,
      Je,
      !1,
      s.queue
    ), s = ra(), n = {
      state: t,
      dispatch: null,
      action: e,
      pending: null
    }, s.queue = n, a = rv.bind(
      null,
      Je,
      n,
      i,
      a
    ), n.dispatch = a, s.memoizedState = e, [t, a, !1];
  }
  function Ff(e) {
    var t = Ut();
    return Pf(t, vt, e);
  }
  function Pf(e, t, a) {
    if (t = hr(
      e,
      t,
      Wf
    )[0], e = pc(xl)[0], typeof t == "object" && t !== null && typeof t.then == "function")
      try {
        var s = Wn(t);
      } catch (o) {
        throw o === Is ? nc : o;
      }
    else s = t;
    t = Ut();
    var n = t.queue, i = n.dispatch;
    return a !== t.memoizedState && (Je.flags |= 2048, Ws(
      9,
      { destroy: void 0 },
      uv.bind(null, n, a),
      null
    )), [s, i, e];
  }
  function uv(e, t) {
    e.action = t;
  }
  function em(e) {
    var t = Ut(), a = vt;
    if (a !== null)
      return Pf(t, a, e);
    Ut(), t = t.memoizedState, a = Ut();
    var s = a.queue.dispatch;
    return a.memoizedState = e, [t, s, !1];
  }
  function Ws(e, t, a, s) {
    return e = { tag: e, create: a, deps: s, inst: t, next: null }, t = Je.updateQueue, t === null && (t = mc(), Je.updateQueue = t), a = t.lastEffect, a === null ? t.lastEffect = e.next = e : (s = a.next, a.next = e, e.next = s, t.lastEffect = e), e;
  }
  function tm() {
    return Ut().memoizedState;
  }
  function yc(e, t, a, s) {
    var n = ra();
    Je.flags |= e, n.memoizedState = Ws(
      1 | t,
      { destroy: void 0 },
      a,
      s === void 0 ? null : s
    );
  }
  function gc(e, t, a, s) {
    var n = Ut();
    s = s === void 0 ? null : s;
    var i = n.memoizedState.inst;
    vt !== null && s !== null && or(s, vt.memoizedState.deps) ? n.memoizedState = Ws(t, i, a, s) : (Je.flags |= e, n.memoizedState = Ws(
      1 | t,
      i,
      a,
      s
    ));
  }
  function am(e, t) {
    yc(8390656, 8, e, t);
  }
  function vr(e, t) {
    gc(2048, 8, e, t);
  }
  function dv(e) {
    Je.flags |= 4;
    var t = Je.updateQueue;
    if (t === null)
      t = mc(), Je.updateQueue = t, t.events = [e];
    else {
      var a = t.events;
      a === null ? t.events = [e] : a.push(e);
    }
  }
  function lm(e) {
    var t = Ut().memoizedState;
    return dv({ ref: t, nextImpl: e }), function() {
      if ((ft & 2) !== 0) throw Error(u(440));
      return t.impl.apply(void 0, arguments);
    };
  }
  function sm(e, t) {
    return gc(4, 2, e, t);
  }
  function nm(e, t) {
    return gc(4, 4, e, t);
  }
  function im(e, t) {
    if (typeof t == "function") {
      e = e();
      var a = t(e);
      return function() {
        typeof a == "function" ? a() : t(null);
      };
    }
    if (t != null)
      return e = e(), t.current = e, function() {
        t.current = null;
      };
  }
  function cm(e, t, a) {
    a = a != null ? a.concat([e]) : null, gc(4, 4, im.bind(null, t, e), a);
  }
  function xr() {
  }
  function om(e, t) {
    var a = Ut();
    t = t === void 0 ? null : t;
    var s = a.memoizedState;
    return t !== null && or(t, s[1]) ? s[0] : (a.memoizedState = [e, t], e);
  }
  function rm(e, t) {
    var a = Ut();
    t = t === void 0 ? null : t;
    var s = a.memoizedState;
    if (t !== null && or(t, s[1]))
      return s[0];
    if (s = e(), vs) {
      D(!0);
      try {
        e();
      } finally {
        D(!1);
      }
    }
    return a.memoizedState = [s, t], s;
  }
  function wr(e, t, a) {
    return a === void 0 || (vl & 1073741824) !== 0 && (ct & 261930) === 0 ? e.memoizedState = t : (e.memoizedState = a, e = xh(), Je.lanes |= e, Gl |= e, a);
  }
  function um(e, t, a, s) {
    return Sa(a, t) ? a : ql.current !== null ? (e = wr(e, a, s), Sa(e, t) || ($t = !0), e) : (vl & 106) === 0 || (vl & 1073741824) !== 0 && (ct & 261930) === 0 ? ($t = !0, e.memoizedState = a) : (e = xh(), Je.lanes |= e, Gl |= e, t);
  }
  function dm(e, t, a, s, n) {
    var i = we.p;
    we.p = i !== 0 && 8 > i ? i : 8;
    var o = oe.T, m = {};
    m.types = o !== null ? o.types : null, oe.T = m, Nr(e, !1, t, a);
    try {
      var k = n(), K = oe.S;
      if (K !== null && K(m, k), k !== null && typeof k == "object" && typeof k.then == "function") {
        var se = iv(
          k,
          s
        );
        Jn(
          e,
          t,
          se,
          Ta(e)
        );
      } else
        Jn(
          e,
          t,
          s,
          Ta(e)
        );
    } catch (ye) {
      Jn(
        e,
        t,
        { then: function() {
        }, status: "rejected", reason: ye },
        Ta()
      );
    } finally {
      we.p = i, o !== null && m.types !== null && (o.types = m.types), oe.T = o;
    }
  }
  function fv() {
  }
  function jr(e, t, a, s) {
    if (e.tag !== 5) throw Error(u(476));
    var n = fm(e).queue;
    dm(
      e,
      n,
      t,
      Qe,
      a === null ? fv : function() {
        return mm(e), a(s);
      }
    );
  }
  function fm(e) {
    var t = e.memoizedState;
    if (t !== null) return t;
    t = {
      memoizedState: Qe,
      baseState: Qe,
      baseQueue: null,
      queue: {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: xl,
        lastRenderedState: Qe
      },
      next: null
    };
    var a = {};
    return t.next = {
      memoizedState: a,
      baseState: a,
      baseQueue: null,
      queue: {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: xl,
        lastRenderedState: a
      },
      next: null
    }, e.memoizedState = t, e = e.alternate, e !== null && (e.memoizedState = t), t;
  }
  function mm(e) {
    var t = fm(e);
    t.next === null && (t = e.alternate.memoizedState), Jn(
      e,
      t.next.queue,
      {},
      Ta()
    );
  }
  function br() {
    return Ft(yn);
  }
  function hm() {
    return Ut().memoizedState;
  }
  function pm() {
    return Ut().memoizedState;
  }
  function mv(e) {
    for (var t = e.return; t !== null; ) {
      switch (t.tag) {
        case 24:
        case 3:
          var a = Ta();
          e = Rl(a);
          var s = Ul(t, e, a);
          s !== null && (xa(s, t, a), Vn(s, t, a)), t = { cache: Wo() }, e.payload = t;
          return;
      }
      t = t.return;
    }
  }
  function hv(e, t, a) {
    var s = Ta();
    a = {
      lane: s,
      revertLane: 0,
      gesture: null,
      action: a,
      hasEagerState: !1,
      eagerState: null,
      next: null
    }, vc(e) ? gm(t, a) : (a = $o(e, t, a, s), a !== null && (xa(a, e, s), vm(a, t, s)));
  }
  function ym(e, t, a) {
    var s = Ta();
    Jn(e, t, a, s);
  }
  function Jn(e, t, a, s) {
    var n = {
      lane: s,
      revertLane: 0,
      gesture: null,
      action: a,
      hasEagerState: !1,
      eagerState: null,
      next: null
    };
    if (vc(e)) gm(t, n);
    else {
      var i = e.alternate;
      if (e.lanes === 0 && (i === null || i.lanes === 0) && (i = t.lastRenderedReducer, i !== null))
        try {
          var o = t.lastRenderedState, m = i(o, a);
          if (n.hasEagerState = !0, n.eagerState = m, Sa(m, o))
            return Zi(e, t, n, 0), jt === null && Ki(), !1;
        } catch {
        } finally {
        }
      if (a = $o(e, t, n, s), a !== null)
        return xa(a, e, s), vm(a, t, s), !0;
    }
    return !1;
  }
  function Nr(e, t, a, s) {
    if (s = {
      lane: 2,
      revertLane: mu(),
      gesture: null,
      action: s,
      hasEagerState: !1,
      eagerState: null,
      next: null
    }, vc(e)) {
      if (t) throw Error(u(479));
    } else
      t = $o(
        e,
        a,
        s,
        2
      ), t !== null && xa(t, e, 2);
  }
  function vc(e) {
    var t = e.alternate;
    return e === Je || t !== null && t === Je;
  }
  function gm(e, t) {
    Ks = dc = !0;
    var a = e.pending;
    a === null ? t.next = t : (t.next = a.next, a.next = t), e.pending = t;
  }
  function vm(e, t, a) {
    if ((a & 4194048) !== 0) {
      var s = t.lanes;
      s &= e.pendingLanes, a |= s, t.lanes = a, ve(e, a);
    }
  }
  var xc = {
    readContext: Ft,
    use: hc,
    useCallback: At,
    useContext: At,
    useEffect: At,
    useImperativeHandle: At,
    useLayoutEffect: At,
    useInsertionEffect: At,
    useMemo: At,
    useReducer: At,
    useRef: At,
    useState: At,
    useDebugValue: At,
    useDeferredValue: At,
    useTransition: At,
    useSyncExternalStore: At,
    useId: At,
    useHostTransitionStatus: At,
    useFormState: At,
    useActionState: At,
    useOptimistic: At,
    useMemoCache: At,
    useCacheRefresh: At,
    useEffectEvent: At
  }, xm = {
    readContext: Ft,
    use: hc,
    useCallback: function(e, t) {
      return ra().memoizedState = [
        e,
        t === void 0 ? null : t
      ], e;
    },
    useContext: Ft,
    useEffect: am,
    useImperativeHandle: function(e, t, a) {
      a = a != null ? a.concat([e]) : null, yc(
        4194308,
        4,
        im.bind(null, t, e),
        a
      );
    },
    useLayoutEffect: function(e, t) {
      return yc(4194308, 4, e, t);
    },
    useInsertionEffect: function(e, t) {
      yc(4, 2, e, t);
    },
    useMemo: function(e, t) {
      var a = ra();
      t = t === void 0 ? null : t;
      var s = e();
      if (vs) {
        D(!0);
        try {
          e();
        } finally {
          D(!1);
        }
      }
      return a.memoizedState = [s, t], s;
    },
    useReducer: function(e, t, a) {
      var s = ra();
      if (a !== void 0) {
        var n = a(t);
        if (vs) {
          D(!0);
          try {
            a(t);
          } finally {
            D(!1);
          }
        }
      } else n = t;
      return s.memoizedState = s.baseState = n, e = {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: e,
        lastRenderedState: n
      }, s.queue = e, e = e.dispatch = hv.bind(
        null,
        Je,
        e
      ), [s.memoizedState, e];
    },
    useRef: function(e) {
      var t = ra();
      return e = { current: e }, t.memoizedState = e;
    },
    useState: function(e) {
      e = yr(e);
      var t = e.queue, a = ym.bind(null, Je, t);
      return t.dispatch = a, [e.memoizedState, a];
    },
    useDebugValue: xr,
    useDeferredValue: function(e, t) {
      var a = ra();
      return wr(a, e, t);
    },
    useTransition: function() {
      var e = yr(!1);
      return e = dm.bind(
        null,
        Je,
        e.queue,
        !0,
        !1
      ), ra().memoizedState = e, [!1, e];
    },
    useSyncExternalStore: function(e, t, a) {
      var s = Je, n = ra();
      if (et) {
        if (a === void 0)
          throw Error(u(407));
        a = a();
      } else {
        if (a = t(), jt === null)
          throw Error(u(349));
        (ct & 127) !== 0 || Hf(s, t, a);
      }
      n.memoizedState = a;
      var i = { value: a, getSnapshot: t };
      return n.queue = i, am(Yf.bind(null, s, i, e), [
        e
      ]), s.flags |= 2048, Ws(
        9,
        { destroy: void 0 },
        $f.bind(
          null,
          s,
          i,
          a,
          t
        ),
        null
      ), a;
    },
    useId: function() {
      var e = ra(), t = jt.identifierPrefix;
      if (et) {
        var a = Pa, s = Fa;
        a = (s & ~(1 << 32 - de(s) - 1)).toString(32) + a, t = "_" + t + "R_" + a, a = fc++, 0 < a && (t += "H" + a.toString(32)), t += "_";
      } else
        a = cv++, t = "_" + t + "r_" + a.toString(32) + "_";
      return e.memoizedState = t;
    },
    useHostTransitionStatus: br,
    useFormState: Jf,
    useActionState: Jf,
    useOptimistic: function(e) {
      var t = ra();
      t.memoizedState = t.baseState = e;
      var a = {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: null,
        lastRenderedState: null
      };
      return t.queue = a, t = Nr.bind(
        null,
        Je,
        !0,
        a
      ), a.dispatch = t, [e, t];
    },
    useMemoCache: mr,
    useCacheRefresh: function() {
      return ra().memoizedState = mv.bind(
        null,
        Je
      );
    },
    useEffectEvent: function(e) {
      var t = ra(), a = { impl: e };
      return t.memoizedState = a, function() {
        if ((ft & 2) !== 0)
          throw Error(u(440));
        return a.impl.apply(void 0, arguments);
      };
    }
  }, wm = {
    readContext: Ft,
    use: hc,
    useCallback: om,
    useContext: Ft,
    useEffect: vr,
    useImperativeHandle: cm,
    useInsertionEffect: sm,
    useLayoutEffect: nm,
    useMemo: rm,
    useReducer: pc,
    useRef: tm,
    useState: function() {
      return pc(xl);
    },
    useDebugValue: xr,
    useDeferredValue: function(e, t) {
      var a = Ut();
      return um(
        a,
        vt.memoizedState,
        e,
        t
      );
    },
    useTransition: function() {
      var e = pc(xl)[0], t = Ut().memoizedState;
      return [
        typeof e == "boolean" ? e : Wn(e),
        t
      ];
    },
    useSyncExternalStore: Bf,
    useId: hm,
    useHostTransitionStatus: br,
    useFormState: Ff,
    useActionState: Ff,
    useOptimistic: function(e, t) {
      var a = Ut();
      return Vf(a, vt, e, t);
    },
    useMemoCache: mr,
    useCacheRefresh: pm,
    useEffectEvent: lm
  }, pv = {
    readContext: Ft,
    use: hc,
    useCallback: om,
    useContext: Ft,
    useEffect: vr,
    useImperativeHandle: cm,
    useInsertionEffect: sm,
    useLayoutEffect: nm,
    useMemo: rm,
    useReducer: pr,
    useRef: tm,
    useState: function() {
      return pr(xl);
    },
    useDebugValue: xr,
    useDeferredValue: function(e, t) {
      var a = Ut();
      return vt === null ? wr(a, e, t) : um(
        a,
        vt.memoizedState,
        e,
        t
      );
    },
    useTransition: function() {
      var e = pr(xl)[0], t = Ut().memoizedState;
      return [
        typeof e == "boolean" ? e : Wn(e),
        t
      ];
    },
    useSyncExternalStore: Bf,
    useId: hm,
    useHostTransitionStatus: br,
    useFormState: em,
    useActionState: em,
    useOptimistic: function(e, t) {
      var a = Ut();
      return vt !== null ? Vf(a, vt, e, t) : (a.baseState = e, [e, a.queue.dispatch]);
    },
    useMemoCache: mr,
    useCacheRefresh: pm,
    useEffectEvent: lm
  };
  function Sr(e, t, a, s) {
    t = e.memoizedState, a = a(s, t), a = a == null ? t : _({}, t, a), e.memoizedState = a, e.lanes === 0 && (e.updateQueue.baseState = a);
  }
  var Cr = {
    enqueueSetState: function(e, t, a) {
      e = e._reactInternals;
      var s = Ta(), n = Rl(s);
      n.payload = t, a != null && (n.callback = a), t = Ul(e, n, s), t !== null && (xa(t, e, s), Vn(t, e, s));
    },
    enqueueReplaceState: function(e, t, a) {
      e = e._reactInternals;
      var s = Ta(), n = Rl(s);
      n.tag = 1, n.payload = t, a != null && (n.callback = a), t = Ul(e, n, s), t !== null && (xa(t, e, s), Vn(t, e, s));
    },
    enqueueForceUpdate: function(e, t) {
      e = e._reactInternals;
      var a = Ta(), s = Rl(a);
      s.tag = 2, t != null && (s.callback = t), t = Ul(e, s, a), t !== null && (xa(t, e, a), Vn(t, e, a));
    }
  };
  function jm(e, t, a, s, n, i, o) {
    return e = e.stateNode, typeof e.shouldComponentUpdate == "function" ? e.shouldComponentUpdate(s, i, o) : t.prototype && t.prototype.isPureReactComponent ? !qn(a, s) || !qn(n, i) : !0;
  }
  function bm(e, t, a, s) {
    e = t.state, typeof t.componentWillReceiveProps == "function" && t.componentWillReceiveProps(a, s), typeof t.UNSAFE_componentWillReceiveProps == "function" && t.UNSAFE_componentWillReceiveProps(a, s), t.state !== e && Cr.enqueueReplaceState(t, t.state, null);
  }
  function xs(e, t) {
    var a = t;
    if ("ref" in t) {
      a = {};
      for (var s in t)
        s !== "ref" && (a[s] = t[s]);
    }
    if (e = e.defaultProps) {
      a === t && (a = _({}, a));
      for (var n in e)
        a[n] === void 0 && (a[n] = e[n]);
    }
    return a;
  }
  function Nm(e) {
    Xi(e);
  }
  function Sm(e) {
    console.error(e);
  }
  function Cm(e) {
    Xi(e);
  }
  function wc(e, t) {
    try {
      var a = e.onUncaughtError;
      a(t.value, { componentStack: t.stack });
    } catch (s) {
      setTimeout(function() {
        throw s;
      });
    }
  }
  function km(e, t, a) {
    try {
      var s = e.onCaughtError;
      s(a.value, {
        componentStack: a.stack,
        errorBoundary: t.tag === 1 ? t.stateNode : null
      });
    } catch (n) {
      setTimeout(function() {
        throw n;
      });
    }
  }
  function kr(e, t, a) {
    return a = Rl(a), a.tag = 3, a.payload = { element: null }, a.callback = function() {
      wc(e, t);
    }, a;
  }
  function zm(e) {
    return e = Rl(e), e.tag = 3, e;
  }
  function _m(e, t, a, s) {
    var n = a.type.getDerivedStateFromError;
    if (typeof n == "function") {
      var i = s.value;
      e.payload = function() {
        return n(i);
      }, e.callback = function() {
        km(t, a, s);
      };
    }
    var o = a.stateNode;
    o !== null && typeof o.componentDidCatch == "function" && (e.callback = function() {
      km(t, a, s), typeof n != "function" && (Ql === null ? Ql = /* @__PURE__ */ new Set([this]) : Ql.add(this));
      var m = s.stack;
      this.componentDidCatch(s.value, {
        componentStack: m !== null ? m : ""
      });
    });
  }
  function yv(e, t, a, s, n) {
    if (a.flags |= 32768, s !== null && typeof s == "object" && typeof s.then == "function") {
      if (t = a.alternate, t !== null && ds(
        t,
        a,
        n,
        !0
      ), a = Pt.current, a !== null) {
        switch (a.tag) {
          case 31:
          case 13:
          case 19:
            return na === null ? $c() : a.alternate === null && Ot === 0 && (Ot = 3), a.flags &= -257, a.flags |= 65536, a.lanes = n, s === ic ? a.flags |= 16384 : (t = a.updateQueue, t === null ? a.updateQueue = /* @__PURE__ */ new Set([s]) : t.add(s), uu(e, s, n)), !1;
          case 22:
            return a.flags |= 65536, s === ic ? a.flags |= 16384 : (t = a.updateQueue, t === null ? (t = {
              transitions: null,
              markerInstances: null,
              retryQueue: /* @__PURE__ */ new Set([s])
            }, a.updateQueue = t) : (a = t.retryQueue, a === null ? t.retryQueue = /* @__PURE__ */ new Set([s]) : a.add(s)), uu(e, s, n)), !1;
        }
        throw Error(u(435, a.tag));
      }
      return uu(e, s, n), $c(), !1;
    }
    if (et)
      return t = Pt.current, t !== null ? ((t.flags & 65536) === 0 && (t.flags |= 256), t.flags |= 65536, t.lanes = n, s !== Io && (e = Error(u(422), { cause: s }), Hn(Ua(e, a)))) : (s !== Io && (t = Error(u(423), {
        cause: s
      }), Hn(
        Ua(t, a)
      )), e = e.current.alternate, e.flags |= 65536, n &= -n, e.lanes |= n, s = Ua(s, a), n = kr(
        e.stateNode,
        s,
        n
      ), ar(e, n), Ot !== 4 && (Ot = 2)), !1;
    var i = Error(u(520), { cause: s });
    if (i = Ua(i, a), ni === null ? ni = [i] : ni.push(i), Ot !== 4 && (Ot = 2), t === null) return !0;
    s = Ua(s, a), a = t;
    do {
      switch (a.tag) {
        case 3:
          return a.flags |= 65536, e = n & -n, a.lanes |= e, e = kr(a.stateNode, s, e), ar(a, e), !1;
        case 1:
          if (t = a.type, i = a.stateNode, (a.flags & 128) === 0 && (typeof t.getDerivedStateFromError == "function" || i !== null && typeof i.componentDidCatch == "function" && (Ql === null || !Ql.has(i))))
            return a.flags |= 65536, n &= -n, a.lanes |= n, n = zm(n), _m(
              n,
              e,
              a,
              s
            ), ar(a, n), !1;
          break;
        case 22:
          if (a.memoizedState !== null)
            return a.flags |= 65536, !1;
      }
      a = a.return;
    } while (a !== null);
    return !1;
  }
  var zr = Error(u(461)), $t = !1;
  function Vt(e, t, a, s) {
    t.child = e === null ? Af(t, null, a, s) : gs(
      t,
      e.child,
      a,
      s
    );
  }
  function Tm(e, t, a, s, n) {
    a = a.render;
    var i = t.ref;
    if ("ref" in s) {
      var o = {};
      for (var m in s)
        m !== "ref" && (o[m] = s[m]);
    } else o = s;
    return fs(t), s = rr(
      e,
      t,
      a,
      o,
      i,
      n
    ), m = ur(), e !== null && !$t ? (dr(e, t, n), wl(e, t, n)) : (et && m && Pi(t), t.flags |= 1, Vt(e, t, s, n), t.child);
  }
  function Mm(e, t, a, s, n) {
    if (e === null) {
      var i = a.type;
      return typeof i == "function" && !Yo(i) && i.defaultProps === void 0 && a.compare === null ? (t.tag = 15, t.type = i, Em(
        e,
        t,
        i,
        s,
        n
      )) : (e = Ji(
        a.type,
        null,
        s,
        t,
        t.mode,
        n
      ), e.ref = t.ref, e.return = t, t.child = e);
    }
    if (i = e.child, !Rr(e, n)) {
      var o = i.memoizedProps;
      if (a = a.compare, a = a !== null ? a : qn, a(o, s) && e.ref === t.ref)
        return wl(e, t, n);
    }
    return t.flags |= 1, e = hl(i, s), e.ref = t.ref, e.return = t, t.child = e;
  }
  function Em(e, t, a, s, n) {
    if (e !== null) {
      var i = e.memoizedProps;
      if (qn(i, s) && e.ref === t.ref)
        if ($t = !1, t.pendingProps = s = i, Rr(e, n))
          (e.flags & 131072) !== 0 && ($t = !0);
        else
          return t.lanes = e.lanes, wl(e, t, n);
    }
    return _r(
      e,
      t,
      a,
      s,
      n
    );
  }
  function Am(e, t, a, s) {
    var n = s.children, i = e !== null ? e.memoizedState : null;
    if (e === null && t.stateNode === null && (t.stateNode = {
      _visibility: 1,
      _pendingMarkers: null,
      _retryCache: null,
      _transitions: null
    }), s.mode === "hidden") {
      if ((t.flags & 128) !== 0) {
        if (i = i !== null ? i.baseLanes | a : a, e !== null) {
          for (s = t.child = e.child, n = 0; s !== null; )
            n = n | s.lanes | s.childLanes, s = s.sibling;
          s = n & ~i;
        } else s = 0, t.child = null;
        return Om(
          e,
          t,
          i,
          a,
          s
        );
      }
      if ((a & 536870912) !== 0)
        t.memoizedState = { baseLanes: 0, cachePool: null }, e !== null && sc(
          t,
          i !== null ? i.cachePool : null
        ), i !== null ? Rf(t, i) : sr(), Uf(t);
      else
        return s = t.lanes = 536870912, Om(
          e,
          t,
          i !== null ? i.baseLanes | a : a,
          a,
          s
        );
    } else
      i !== null ? (sc(t, i.cachePool), Rf(t, i), Bl(), t.memoizedState = null) : (e !== null && sc(t, null), sr(), Bl());
    return Vt(e, t, n, a), t.child;
  }
  function Fn(e, t) {
    return e !== null && e.tag === 22 || t.stateNode !== null || (t.stateNode = {
      _visibility: 1,
      _pendingMarkers: null,
      _retryCache: null,
      _transitions: null
    }), t.sibling;
  }
  function Om(e, t, a, s, n) {
    var i = Fo();
    return i = i === null ? null : { parent: Bt._currentValue, pool: i }, t.memoizedState = {
      baseLanes: a,
      cachePool: i
    }, e !== null && sc(t, null), sr(), Uf(t), e !== null && ds(e, t, s, !0), t.childLanes = n, null;
  }
  function jc(e, t) {
    return t = bc(
      { mode: t.mode, children: t.children },
      e.mode
    ), t.ref = e.ref, e.child = t, t.return = e, t;
  }
  function Dm(e, t, a) {
    return gs(t, e.child, null, a), e = jc(t, t.pendingProps), e.flags |= 2, Ca(t), t.memoizedState = null, e;
  }
  function gv(e, t, a) {
    var s = t.pendingProps, n = (t.flags & 128) !== 0;
    if (t.flags &= -129, e === null) {
      if (et) {
        if (s.mode === "hidden")
          return e = jc(t, s), t.lanes = 536870912, e.memoizedState = { baseLanes: 0, cachePool: null }, Fn(null, e);
        if (ir(t), (e = St) ? (e = ip(
          e,
          Ba
        ), e = e !== null && e.data === "&" ? e : null, e !== null && (t.memoizedState = {
          dehydrated: e,
          treeContext: Tl !== null ? { id: Fa, overflow: Pa } : null,
          retryLane: 536870912,
          hydrationErrors: null
        }, a = gf(e), a.return = t, t.child = a, Kt = t, St = null)) : e = null, e === null) throw El(t);
        return t.lanes = 536870912, null;
      }
      return jc(t, s);
    }
    var i = e.memoizedState;
    if (i !== null) {
      var o = i.dehydrated;
      if (ir(t), n)
        if (t.flags & 256)
          t.flags &= -257, t = Dm(
            e,
            t,
            a
          );
        else if (t.memoizedState !== null)
          t.child = e.child, t.flags |= 128, t = null;
        else throw Error(u(558));
      else if ($t || ds(e, t, a, !1), n = (a & e.childLanes) !== 0, $t || n) {
        if (ql.current === null) {
          if (s = jt, s !== null && (o = Re(s, a), o !== 0 && o !== i.retryLane))
            throw i.retryLane = o, cs(e, o), xa(s, e, o), zr;
          $c();
        }
        t = Dm(
          e,
          t,
          a
        );
      } else
        e = i.treeContext, St = $a(o.nextSibling), Kt = t, et = !0, Ml = null, Ba = !1, e !== null && wf(t, e), t = jc(t, s), t.flags |= 134221824;
      return t;
    }
    return e = hl(e.child, {
      mode: s.mode,
      children: s.children
    }), e.ref = t.ref, t.child = e, e.return = t, e;
  }
  function Js(e, t) {
    var a = t.ref;
    if (a === null)
      e !== null && e.ref !== null && (t.flags |= 4194816);
    else {
      if (typeof a != "function" && typeof a != "object")
        throw Error(u(284));
      (e === null || e.ref !== a) && (t.flags |= 4194816);
    }
  }
  function _r(e, t, a, s, n) {
    return fs(t), a = rr(
      e,
      t,
      a,
      s,
      void 0,
      n
    ), s = ur(), e !== null && !$t ? (dr(e, t, n), wl(e, t, n)) : (et && s && Pi(t), t.flags |= 1, Vt(e, t, a, n), t.child);
  }
  function Rm(e, t, a, s, n, i) {
    return fs(t), t.updateQueue = null, a = Lf(
      t,
      s,
      a,
      n
    ), qf(e), s = ur(), e !== null && !$t ? (dr(e, t, i), wl(e, t, i)) : (et && s && Pi(t), t.flags |= 1, Vt(e, t, a, i), t.child);
  }
  function Um(e, t, a, s, n) {
    if (fs(t), t.stateNode === null) {
      var i = $s, o = a.contextType;
      typeof o == "object" && o !== null && (i = Ft(o)), i = new a(s, i), t.memoizedState = i.state !== null && i.state !== void 0 ? i.state : null, i.updater = Cr, t.stateNode = i, i._reactInternals = t, i = t.stateNode, i.props = s, i.state = t.memoizedState, i.refs = {}, er(t), o = a.contextType, i.context = typeof o == "object" && o !== null ? Ft(o) : $s, i.state = t.memoizedState, o = a.getDerivedStateFromProps, typeof o == "function" && (Sr(
        t,
        a,
        o,
        s
      ), i.state = t.memoizedState), typeof a.getDerivedStateFromProps == "function" || typeof i.getSnapshotBeforeUpdate == "function" || typeof i.UNSAFE_componentWillMount != "function" && typeof i.componentWillMount != "function" || (o = i.state, typeof i.componentWillMount == "function" && i.componentWillMount(), typeof i.UNSAFE_componentWillMount == "function" && i.UNSAFE_componentWillMount(), o !== i.state && Cr.enqueueReplaceState(i, i.state, null), Xn(t, s, i, n), In(), i.state = t.memoizedState), typeof i.componentDidMount == "function" && (t.flags |= 4194308), s = !0;
    } else if (e === null) {
      i = t.stateNode;
      var m = t.memoizedProps, k = xs(a, m);
      i.props = k;
      var K = i.context, se = a.contextType;
      o = $s, typeof se == "object" && se !== null && (o = Ft(se));
      var ye = a.getDerivedStateFromProps;
      se = typeof ye == "function" || typeof i.getSnapshotBeforeUpdate == "function", m = t.pendingProps !== m, se || typeof i.UNSAFE_componentWillReceiveProps != "function" && typeof i.componentWillReceiveProps != "function" || (m || K !== o) && bm(
        t,
        i,
        s,
        o
      ), Dl = !1;
      var V = t.memoizedState;
      i.state = V, Xn(t, s, i, n), In(), K = t.memoizedState, m || V !== K || Dl ? (typeof ye == "function" && (Sr(
        t,
        a,
        ye,
        s
      ), K = t.memoizedState), (k = Dl || jm(
        t,
        a,
        k,
        s,
        V,
        K,
        o
      )) ? (se || typeof i.UNSAFE_componentWillMount != "function" && typeof i.componentWillMount != "function" || (typeof i.componentWillMount == "function" && i.componentWillMount(), typeof i.UNSAFE_componentWillMount == "function" && i.UNSAFE_componentWillMount()), typeof i.componentDidMount == "function" && (t.flags |= 4194308)) : (typeof i.componentDidMount == "function" && (t.flags |= 4194308), t.memoizedProps = s, t.memoizedState = K), i.props = s, i.state = K, i.context = o, s = k) : (typeof i.componentDidMount == "function" && (t.flags |= 4194308), s = !1);
    } else {
      i = t.stateNode, tr(e, t), o = t.memoizedProps, se = xs(a, o), i.props = se, ye = t.pendingProps, V = i.context, K = a.contextType, k = $s, typeof K == "object" && K !== null && (k = Ft(K)), m = a.getDerivedStateFromProps, (K = typeof m == "function" || typeof i.getSnapshotBeforeUpdate == "function") || typeof i.UNSAFE_componentWillReceiveProps != "function" && typeof i.componentWillReceiveProps != "function" || (o !== ye || V !== k) && bm(
        t,
        i,
        s,
        k
      ), Dl = !1, V = t.memoizedState, i.state = V, Xn(t, s, i, n), In();
      var te = t.memoizedState;
      o !== ye || V !== te || Dl || e !== null && e.dependencies !== null && ac(e.dependencies) ? (typeof m == "function" && (Sr(
        t,
        a,
        m,
        s
      ), te = t.memoizedState), (se = Dl || jm(
        t,
        a,
        se,
        s,
        V,
        te,
        k
      ) || e !== null && e.dependencies !== null && ac(e.dependencies)) ? (K || typeof i.UNSAFE_componentWillUpdate != "function" && typeof i.componentWillUpdate != "function" || (typeof i.componentWillUpdate == "function" && i.componentWillUpdate(s, te, k), typeof i.UNSAFE_componentWillUpdate == "function" && i.UNSAFE_componentWillUpdate(
        s,
        te,
        k
      )), typeof i.componentDidUpdate == "function" && (t.flags |= 4), typeof i.getSnapshotBeforeUpdate == "function" && (t.flags |= 1024)) : (typeof i.componentDidUpdate != "function" || o === e.memoizedProps && V === e.memoizedState || (t.flags |= 4), typeof i.getSnapshotBeforeUpdate != "function" || o === e.memoizedProps && V === e.memoizedState || (t.flags |= 1024), t.memoizedProps = s, t.memoizedState = te), i.props = s, i.state = te, i.context = k, s = se) : (typeof i.componentDidUpdate != "function" || o === e.memoizedProps && V === e.memoizedState || (t.flags |= 4), typeof i.getSnapshotBeforeUpdate != "function" || o === e.memoizedProps && V === e.memoizedState || (t.flags |= 1024), s = !1);
    }
    return i = s, Js(e, t), s = (t.flags & 128) !== 0, i || s ? (i = t.stateNode, a = s && typeof a.getDerivedStateFromError != "function" ? null : i.render(), t.flags |= 1, e !== null && s ? (t.child = gs(
      t,
      e.child,
      null,
      n
    ), t.child = gs(
      t,
      null,
      a,
      n
    )) : Vt(e, t, a, n), t.memoizedState = i.state, e = t.child) : e = wl(
      e,
      t,
      n
    ), e;
  }
  function qm(e, t, a, s) {
    return rs(), t.flags |= 256, Vt(e, t, a, s), t.child;
  }
  var Tr = {
    dehydrated: null,
    treeContext: null,
    retryLane: 0,
    hydrationErrors: null
  };
  function Mr(e) {
    return { baseLanes: e, cachePool: kf() };
  }
  function Er(e, t, a) {
    return e = e !== null ? e.childLanes & ~a : 0, t && (e |= _a), e;
  }
  function Lm(e, t, a) {
    var s = t.pendingProps, n = !1, i = (t.flags & 128) !== 0, o;
    if ((o = i) || (o = e !== null && e.memoizedState === null ? !1 : (ea.current & 2) !== 0), o && (n = !0, t.flags &= -129), o = (t.flags & 32) !== 0, t.flags &= -33, e === null) {
      if (et) {
        if (n ? Ll(t) : Bl(), (e = St) ? (e = ip(
          e,
          Ba
        ), e = e !== null && e.data !== "&" ? e : null, e !== null && (t.memoizedState = {
          dehydrated: e,
          treeContext: Tl !== null ? { id: Fa, overflow: Pa } : null,
          retryLane: 536870912,
          hydrationErrors: null
        }, a = gf(e), a.return = t, t.child = a, Kt = t, St = null)) : e = null, e === null) throw El(t);
        return Mu(e) ? t.lanes = 32 : t.lanes = 536870912, null;
      }
      return i = s.children, s = s.fallback, n ? (Bl(), n = t.mode, i = bc(
        { mode: "hidden", children: i },
        n
      ), s = os(
        s,
        n,
        a,
        null
      ), i.return = t, s.return = t, i.sibling = s, t.child = i, s = t.child, s.memoizedState = Mr(a), s.childLanes = Er(
        e,
        o,
        a
      ), t.memoizedState = Tr, Fn(null, s)) : (Ll(t), Ar(t, i));
    }
    var m = e.memoizedState;
    if (m !== null) {
      var k = m.dehydrated;
      if (k !== null)
        return vv(
          e,
          t,
          i,
          o,
          s,
          k,
          m,
          a
        );
    }
    return n ? (Bl(), n = s.fallback, i = t.mode, m = e.child, k = m.sibling, s = hl(m, {
      mode: "hidden",
      children: s.children
    }), s.subtreeFlags = m.subtreeFlags & 1206910976, k !== null ? n = hl(k, n) : (n = os(
      n,
      i,
      a,
      null
    ), n.flags |= 2), n.return = t, s.return = t, s.sibling = n, t.child = s, Fn(null, s), s = t.child, n = e.child.memoizedState, n === null ? n = Mr(a) : (i = n.cachePool, i !== null ? (m = Bt._currentValue, i = i.parent !== m ? { parent: m, pool: m } : i) : i = kf(), n = {
      baseLanes: n.baseLanes | a,
      cachePool: i
    }), s.memoizedState = n, s.childLanes = Er(
      e,
      o,
      a
    ), t.memoizedState = Tr, Fn(e.child, s)) : (Ll(t), a = e.child, e = a.sibling, a = hl(a, {
      mode: "visible",
      children: s.children
    }), a.return = t, a.sibling = null, e !== null && (o = t.deletions, o === null ? (t.deletions = [e], t.flags |= 16) : o.push(e)), t.child = a, t.memoizedState = null, a);
  }
  function Ar(e, t) {
    return t = bc(
      { mode: "visible", children: t },
      e.mode
    ), t.return = e, e.child = t;
  }
  function bc(e, t) {
    return e = pa(22, e, null, t), e.lanes = 0, e;
  }
  function Nc(e, t, a) {
    return gs(t, e.child, null, a), e = Ar(
      t,
      t.pendingProps.children
    ), e.flags |= 2, t.memoizedState = null, e;
  }
  function vv(e, t, a, s, n, i, o, m) {
    if (a)
      return t.flags & 256 ? (Ll(t), t.flags &= -257, Nc(
        e,
        t,
        m
      )) : t.memoizedState !== null ? (Bl(), t.child = e.child, t.flags |= 128, null) : (Bl(), i = n.fallback, o = t.mode, n = bc(
        { mode: "visible", children: n.children },
        o
      ), i = os(
        i,
        o,
        m,
        null
      ), i.flags |= 2, n.return = t, i.return = t, n.sibling = i, t.child = n, gs(t, e.child, null, m), n = t.child, n.memoizedState = Mr(m), n.childLanes = Er(
        e,
        s,
        m
      ), t.memoizedState = Tr, Fn(null, n));
    if (Ll(t), Mu(i)) {
      if (s = i.nextSibling && i.nextSibling.dataset, s) var k = s.dgst;
      return s = k, s !== "" && (n = Error(u(419)), n.stack = "", n.digest = s, Hn({ value: n, source: null, stack: null })), Nc(
        e,
        t,
        m
      );
    }
    if ($t || ds(e, t, m, !1), s = (m & e.childLanes) !== 0, $t || s) {
      if (ql.current !== null)
        return Nc(
          e,
          t,
          m
        );
      if (s = jt, s !== null && (n = Re(
        s,
        m
      ), n !== 0 && n !== o.retryLane))
        throw o.retryLane = n, cs(e, n), xa(s, e, n), zr;
      return Tu(i) || $c(), Nc(
        e,
        t,
        m
      );
    }
    return Tu(i) ? (t.flags |= 192, t.child = e.child, null) : (e = o.treeContext, St = $a(i.nextSibling), Kt = t, et = !0, Ml = null, Ba = !1, e !== null && wf(t, e), t = Ar(
      t,
      n.children
    ), t.flags |= 134221824, t);
  }
  function Bm(e, t, a) {
    e.lanes |= t;
    var s = e.alternate;
    s !== null && (s.lanes |= t), tc(e.return, t, a);
  }
  function Hm(e) {
    for (var t = null; e !== null; ) {
      var a = e.alternate;
      a !== null && uc(a) === null && (t = e), e = e.sibling;
    }
    return t;
  }
  function Sc(e, t, a, s, n, i) {
    var o = e.memoizedState;
    o === null ? e.memoizedState = {
      isBackwards: t,
      rendering: null,
      renderingStartTime: 0,
      last: s,
      tail: a,
      tailMode: n,
      treeForkCount: i
    } : (o.isBackwards = t, o.rendering = null, o.renderingStartTime = 0, o.last = s, o.tail = a, o.tailMode = n, o.treeForkCount = i);
  }
  function Or(e) {
    var t = e.child;
    for (e.child = null; t !== null; ) {
      var a = t.sibling;
      t.sibling = e.child, e.child = t, t = a;
    }
  }
  function Dr(e, t, a) {
    var s = t.pendingProps, n = s.revealOrder, i = s.tail;
    s = s.children;
    var o = ea.current;
    if (t.flags & 128)
      return Kn(t, o), null;
    var m = (o & 2) !== 0;
    if (m ? (o = o & 1 | 2, t.flags |= 128) : o &= 1, Kn(t, o), n === "backwards" && e !== null ? (Or(e), Vt(e, t, s, a), Or(e)) : Vt(e, t, s, a), s = et ? Bn : 0, !m && e !== null && (e.flags & 128) !== 0)
      e: for (e = t.child; e !== null; ) {
        if (e.tag === 13)
          e.memoizedState !== null && Bm(e, a, t);
        else if (e.tag === 19)
          Bm(e, a, t);
        else if (e.child !== null) {
          e.child.return = e, e = e.child;
          continue;
        }
        if (e === t) break e;
        for (; e.sibling === null; ) {
          if (e.return === null || e.return === t)
            break e;
          e = e.return;
        }
        e.sibling.return = e.return, e = e.sibling;
      }
    switch (n) {
      case "backwards":
        a = Hm(t.child), a === null ? (n = t.child, t.child = null) : (n = a.sibling, a.sibling = null, Or(t)), Sc(
          t,
          !0,
          n,
          null,
          i,
          s
        );
        break;
      case "unstable_legacy-backwards":
        for (a = null, n = t.child, t.child = null; n !== null; ) {
          if (e = n.alternate, e !== null && uc(e) === null) {
            t.child = n;
            break;
          }
          e = n.sibling, n.sibling = a, a = n, n = e;
        }
        Sc(
          t,
          !0,
          a,
          null,
          i,
          s
        );
        break;
      case "together":
        Sc(
          t,
          !1,
          null,
          null,
          void 0,
          s
        );
        break;
      case "independent":
        t.memoizedState = null;
        break;
      default:
        a = Hm(t.child), a === null ? (n = t.child, t.child = null) : (n = a.sibling, a.sibling = null), Sc(
          t,
          !1,
          n,
          a,
          i,
          s
        );
    }
    return t.child;
  }
  function $m(e, t, a) {
    var s = t.pendingProps;
    return Al(t, t.type, s.value), Vt(e, t, s.children, a), t.child;
  }
  function wl(e, t, a) {
    if (e !== null && (t.dependencies = e.dependencies), Gl |= t.lanes, (a & t.childLanes) === 0)
      if (e !== null) {
        if (ds(
          e,
          t,
          a,
          !1
        ), (a & t.childLanes) === 0)
          return null;
      } else return null;
    if (e !== null && t.child !== e.child)
      throw Error(u(153));
    if (t.child !== null) {
      for (e = t.child, a = hl(e, e.pendingProps), t.child = a, a.return = t; e.sibling !== null; )
        e = e.sibling, a = a.sibling = hl(e, e.pendingProps), a.return = t;
      a.sibling = null;
    }
    return t.child;
  }
  function Rr(e, t) {
    return (e.lanes & t) !== 0 ? !0 : (e = e.dependencies, !!(e !== null && ac(e)));
  }
  function xv(e, t, a) {
    switch (t.tag) {
      case 3:
        rt(t, t.stateNode.containerInfo), Al(t, Bt, e.memoizedState.cache), rs();
        break;
      case 27:
      case 5:
        ue(t);
        break;
      case 4:
        rt(t, t.stateNode.containerInfo);
        break;
      case 10:
        Al(
          t,
          t.type,
          t.memoizedProps.value
        );
        break;
      case 31:
        if (t.memoizedState !== null)
          return t.flags |= 128, ir(t), null;
        break;
      case 13:
        var s = t.memoizedState;
        if (s !== null) {
          if (s.dehydrated !== null)
            return Ll(t), t.flags |= 128, null;
          s = ds(
            e,
            t,
            a,
            !1
          );
          var n = t.child.childLanes;
          return s || (a & n) !== 0 ? Lm(e, t, a) : (Ll(t), e = wl(
            e,
            t,
            a
          ), e !== null ? e.sibling : null);
        }
        Ll(t);
        break;
      case 19:
        if (t.flags & 128)
          return Dr(
            e,
            t,
            a
          );
        if (n = (e.flags & 128) !== 0, s = (a & t.childLanes) !== 0, s || (ds(
          e,
          t,
          a,
          !1
        ), s = (a & t.childLanes) !== 0), n) {
          if (s)
            return Dr(
              e,
              t,
              a
            );
          t.flags |= 128;
        }
        if (n = t.memoizedState, n !== null && (n.rendering = null, n.tail = null, n.lastEffect = null), Kn(t, ea.current), s) break;
        return null;
      case 22:
        return t.lanes = 0, Am(
          e,
          t,
          a,
          t.pendingProps
        );
      case 24:
        Al(t, Bt, e.memoizedState.cache);
    }
    return wl(e, t, a);
  }
  function Ym(e, t, a) {
    if (e !== null)
      if (e.memoizedProps !== t.pendingProps)
        $t = !0;
      else {
        if (!Rr(e, a) && (t.flags & 128) === 0)
          return $t = !1, xv(
            e,
            t,
            a
          );
        $t = (e.flags & 131072) !== 0;
      }
    else
      $t = !1, et && (t.flags & 1048576) !== 0 && xf(t, Bn, t.index);
    switch (t.lanes = 0, t.tag) {
      case 16:
        e: {
          var s = t.pendingProps;
          if (e = ps(t.elementType), t.type = e, typeof e == "function")
            Yo(e) ? (s = xs(e, s), t.tag = 1, t = Um(
              null,
              t,
              e,
              s,
              a
            )) : (t.tag = 0, t = _r(
              null,
              t,
              e,
              s,
              a
            ));
          else {
            if (e != null) {
              var n = e.$$typeof;
              if (n === h) {
                t.tag = 11, t = Tm(
                  null,
                  t,
                  e,
                  s,
                  a
                );
                break e;
              } else if (n === ce) {
                t.tag = 14, t = Mm(
                  null,
                  t,
                  e,
                  s,
                  a
                );
                break e;
              } else if (n === Y) {
                t.tag = 10, t.type = e, t = $m(
                  null,
                  t,
                  a
                );
                break e;
              }
            }
            throw t = Be(e) || e, Error(u(306, t, ""));
          }
        }
        return t;
      case 0:
        return _r(
          e,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 1:
        return s = t.type, n = xs(
          s,
          t.pendingProps
        ), Um(
          e,
          t,
          s,
          n,
          a
        );
      case 3:
        e: {
          if (rt(
            t,
            t.stateNode.containerInfo
          ), e === null) throw Error(u(387));
          s = t.pendingProps;
          var i = t.memoizedState;
          n = i.element, tr(e, t), Xn(t, s, null, a);
          var o = t.memoizedState;
          if (s = o.cache, Al(t, Bt, s), s !== i.cache && Zo(
            t,
            [Bt],
            a,
            !0
          ), In(), s = o.element, i.isDehydrated)
            if (i = {
              element: s,
              isDehydrated: !1,
              cache: o.cache
            }, t.updateQueue.baseState = i, t.memoizedState = i, t.flags & 256) {
              t = qm(
                e,
                t,
                s,
                a
              );
              break e;
            } else if (s !== n) {
              n = Ua(
                Error(u(424)),
                t
              ), Hn(n), t = qm(
                e,
                t,
                s,
                a
              );
              break e;
            } else {
              switch (e = t.stateNode.containerInfo, e.nodeType) {
                case 9:
                  e = e.body;
                  break;
                default:
                  e = e.nodeName === "HTML" ? e.ownerDocument.body : e;
              }
              for (St = $a(e.firstChild), Kt = t, et = !0, Ml = null, Ba = !0, a = Af(
                t,
                null,
                s,
                a
              ), t.child = a; a; )
                a.flags = a.flags & -3 | 134221824, a = a.sibling;
            }
          else {
            if (rs(), s === n) {
              t = wl(
                e,
                t,
                a
              );
              break e;
            }
            Vt(e, t, s, a);
          }
          t = t.child;
        }
        return t;
      case 26:
        return Js(e, t), e === null ? (a = mp(
          t.type,
          null,
          t.pendingProps,
          null
        )) ? t.memoizedState = a : et || (t.stateNode = Ih(
          t.type,
          t.pendingProps,
          kt.current,
          t
        )) : t.memoizedState = mp(
          t.type,
          e.memoizedProps,
          t.pendingProps,
          e.memoizedState
        ), null;
      case 27:
        return ue(t), e === null && et && (s = t.stateNode = rp(
          t.type,
          t.pendingProps,
          kt.current
        ), Kt = t, Ba = !0, n = St, Xl(t.type) ? (Eu = n, St = $a(s.firstChild)) : St = n), Vt(
          e,
          t,
          t.pendingProps.children,
          a
        ), Js(e, t), e === null && (t.flags |= 4194304), t.child;
      case 5:
        return e === null && et && ((n = s = St) && (s = mx(
          s,
          t.type,
          t.pendingProps,
          Ba
        ), s !== null ? (t.stateNode = s, Kt = t, St = $a(s.firstChild), Ba = !1, n = !0) : n = !1), n || El(t)), ue(t), n = t.type, i = t.pendingProps, o = e !== null ? e.memoizedProps : null, s = i.children, bu(n, i) ? s = null : o !== null && bu(n, o) && (t.flags |= 32), t.memoizedState !== null && (n = rr(
          e,
          t,
          ov,
          null,
          null,
          a
        ), yn._currentValue = n), Js(e, t), Vt(e, t, s, a), t.child;
      case 6:
        return e === null && et && ((e = a = St) && (a = hx(
          a,
          t.pendingProps,
          Ba
        ), a !== null ? (t.stateNode = a, Kt = t, St = null, e = !0) : e = !1), e || El(t)), null;
      case 13:
        return Lm(e, t, a);
      case 4:
        return rt(
          t,
          t.stateNode.containerInfo
        ), s = t.pendingProps, e === null ? t.child = gs(
          t,
          null,
          s,
          a
        ) : Vt(e, t, s, a), t.child;
      case 11:
        return Tm(
          e,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 7:
        return s = t.pendingProps, Js(e, t), Vt(e, t, s, a), t.child;
      case 8:
        return Vt(
          e,
          t,
          t.pendingProps.children,
          a
        ), t.child;
      case 12:
        return Vt(
          e,
          t,
          t.pendingProps.children,
          a
        ), t.child;
      case 10:
        return $m(e, t, a);
      case 9:
        return n = t.type._context, s = t.pendingProps.children, fs(t), n = Ft(n), s = s(n), t.flags |= 1, Vt(e, t, s, a), t.child;
      case 14:
        return Mm(
          e,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 15:
        return Em(
          e,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 19:
        return Dr(e, t, a);
      case 31:
        return gv(e, t, a);
      case 22:
        return Am(
          e,
          t,
          a,
          t.pendingProps
        );
      case 24:
        return fs(t), s = Ft(Bt), e === null ? (n = Fo(), n === null && (n = jt, i = Wo(), n.pooledCache = i, i.refCount++, i !== null && (n.pooledCacheLanes |= a), n = i), t.memoizedState = { parent: s, cache: n }, er(t), Al(t, Bt, n)) : ((e.lanes & a) !== 0 && (tr(e, t), Xn(t, null, null, a), In()), n = e.memoizedState, i = t.memoizedState, n.parent !== s ? (n = { parent: s, cache: s }, t.memoizedState = n, t.lanes === 0 && (t.memoizedState = t.updateQueue.baseState = n), Al(t, Bt, s)) : (s = i.cache, Al(t, Bt, s), s !== n.cache && Zo(
          t,
          [Bt],
          a,
          !0
        ))), Vt(
          e,
          t,
          t.pendingProps.children,
          a
        ), t.child;
      case 30:
        return t.stateNode === null && (t.stateNode = {
          autoName: null,
          paired: null,
          clones: null,
          ref: null
        }), s = t.pendingProps, s.name != null && s.name !== "auto" ? t.flags |= e === null ? 18882560 : 18874368 : et && Pi(t), e !== null && e.memoizedProps.name !== s.name ? t.flags |= 4194816 : Js(e, t), Vt(e, t, s.children, a), t.child;
      case 29:
        throw t.pendingProps;
    }
    throw Error(u(156, t.tag));
  }
  function jl(e) {
    e.flags |= 4;
  }
  function Ur(e, t, a, s, n) {
    var i;
    if ((i = (e.mode & 32) !== 0) && (i = a === null ? gp(t, s) : gp(t, s) && (s.src !== a.src || s.srcSet !== a.srcSet)), i) {
      if (e.flags |= 16777216, (n & 335544128) === n)
        if (e.stateNode.complete) e.flags |= 8192;
        else if (Nh()) e.flags |= 8192;
        else
          throw ys = ic, Po;
    } else e.flags &= -16777217;
  }
  function Gm(e, t) {
    if (t.type !== "stylesheet" || (t.state.loading & 4) !== 0)
      e.flags &= -16777217;
    else if (e.flags |= 16777216, !vp(t))
      if (Nh()) e.flags |= 8192;
      else
        throw ys = ic, Po;
  }
  function Cc(e, t) {
    t !== null && (e.flags |= 4), e.flags & 16384 && (t = e.tag !== 22 ? Ri() : 536870912, e.lanes |= t, an |= t);
  }
  function Pn(e, t) {
    if (!et)
      switch (e.tailMode) {
        case "visible":
          break;
        case "collapsed":
          for (var a = e.tail, s = null; a !== null; )
            a.alternate !== null && (s = a), a = a.sibling;
          s === null ? t || e.tail === null ? e.tail = null : e.tail.sibling = null : s.sibling = null;
          break;
        default:
          for (t = e.tail, a = null; t !== null; )
            t.alternate !== null && (a = t), t = t.sibling;
          a === null ? e.tail = null : a.sibling = null;
      }
  }
  function Ct(e) {
    var t = e.alternate !== null && e.alternate.child === e.child, a = 0, s = 0;
    if (t)
      for (var n = e.child; n !== null; )
        a |= n.lanes | n.childLanes, s |= n.subtreeFlags & 1206910976, s |= n.flags & 1206910976, n.return = e, n = n.sibling;
    else
      for (n = e.child; n !== null; )
        a |= n.lanes | n.childLanes, s |= n.subtreeFlags, s |= n.flags, n.return = e, n = n.sibling;
    return e.subtreeFlags |= s, e.childLanes = a, t;
  }
  function wv(e, t, a) {
    var s = t.pendingProps;
    switch (Vo(t), t.tag) {
      case 16:
      case 15:
      case 0:
      case 11:
      case 7:
      case 8:
      case 12:
      case 9:
      case 14:
        return Ct(t), null;
      case 1:
        return Ct(t), null;
      case 3:
        return a = t.stateNode, s = null, e !== null && (s = e.memoizedState.cache), t.memoizedState.cache !== s && (t.flags |= 2048), gl(Bt), I(), a.pendingContext && (a.context = a.pendingContext, a.pendingContext = null), (e === null || e.child === null) && (Qs(t) ? jl(t) : e === null || e.memoizedState.isDehydrated && (t.flags & 256) === 0 || (t.flags |= 1024, Xo())), Ct(t), null;
      case 26:
        var n = t.type, i = t.memoizedState;
        return e === null ? (jl(t), i !== null ? (Ct(t), Gm(t, i)) : (Ct(t), Ur(
          t,
          n,
          null,
          s,
          a
        ))) : i ? i !== e.memoizedState ? (jl(t), Ct(t), Gm(t, i)) : (Ct(t), t.flags &= -16777217) : (e = e.memoizedProps, e !== s && jl(t), Ct(t), Ur(
          t,
          n,
          e,
          s,
          a
        )), null;
      case 27:
        if (fe(t), a = kt.current, n = t.type, e !== null && t.stateNode != null)
          e.memoizedProps !== s && jl(t);
        else {
          if (!s) {
            if (t.stateNode === null)
              throw Error(u(166));
            return Ct(t), t.subtreeFlags &= -33554433, null;
          }
          e = at.current, Qs(t) ? jf(t) : (e = rp(n, s, a), t.stateNode = e, jl(t));
        }
        return Ct(t), t.subtreeFlags &= -33554433, null;
      case 5:
        if (fe(t), n = t.type, e !== null && t.stateNode != null)
          e.memoizedProps !== s && jl(t);
        else {
          if (!s) {
            if (t.stateNode === null)
              throw Error(u(166));
            return Ct(t), t.subtreeFlags &= -33554433, null;
          }
          if (i = at.current, Qs(t))
            jf(t);
          else {
            var o = ui(
              kt.current
            );
            switch (i) {
              case 1:
                i = o.createElementNS(
                  "http://www.w3.org/2000/svg",
                  n
                );
                break;
              case 2:
                i = o.createElementNS(
                  "http://www.w3.org/1998/Math/MathML",
                  n
                );
                break;
              default:
                switch (n) {
                  case "svg":
                    i = o.createElementNS(
                      "http://www.w3.org/2000/svg",
                      n
                    );
                    break;
                  case "math":
                    i = o.createElementNS(
                      "http://www.w3.org/1998/Math/MathML",
                      n
                    );
                    break;
                  case "script":
                    i = o.createElement("div"), i.innerHTML = "<script><\/script>", i = i.removeChild(
                      i.firstChild
                    );
                    break;
                  case "select":
                    i = typeof s.is == "string" ? o.createElement("select", {
                      is: s.is
                    }) : o.createElement("select"), s.multiple ? i.multiple = !0 : s.size && (i.size = s.size);
                    break;
                  default:
                    i = typeof s.is == "string" ? o.createElement(n, { is: s.is }) : o.createElement(n);
                }
            }
            i[Jt] = t, i[ha] = s;
            e: for (o = t.child; o !== null; ) {
              if (o.tag === 5 || o.tag === 6)
                i.appendChild(o.stateNode);
              else if (o.tag !== 4 && o.tag !== 27 && o.child !== null) {
                o.child.return = o, o = o.child;
                continue;
              }
              if (o === t) break e;
              for (; o.sibling === null; ) {
                if (o.return === null || o.return === t)
                  break e;
                o = o.return;
              }
              o.sibling.return = o.return, o = o.sibling;
            }
            t.stateNode = i;
            e: switch (aa(i, n, s), n) {
              case "button":
              case "input":
              case "select":
              case "textarea":
                s = !!s.autoFocus;
                break e;
              case "img":
                s = !0;
                break e;
              default:
                s = !1;
            }
            s && jl(t);
          }
        }
        return Ct(t), t.subtreeFlags &= -33554433, Ur(
          t,
          t.type,
          e === null ? null : e.memoizedProps,
          t.pendingProps,
          a
        ), null;
      case 6:
        if (e && t.stateNode != null)
          e.memoizedProps !== s && jl(t);
        else {
          if (typeof s != "string" && t.stateNode === null)
            throw Error(u(166));
          if (e = kt.current, Qs(t)) {
            if (e = t.stateNode, a = t.memoizedProps, s = null, n = Kt, n !== null)
              switch (n.tag) {
                case 27:
                case 5:
                  s = n.memoizedProps;
              }
            e[Jt] = t, e = !!(e.nodeValue === a || s !== null && s.suppressHydrationWarning === !0 || Yh(e.nodeValue, a)), e || El(t, !0);
          } else
            e = ui(e).createTextNode(
              s
            ), e[Jt] = t, t.stateNode = e;
        }
        return Ct(t), null;
      case 31:
        if (a = t.memoizedState, e === null || e.memoizedState !== null) {
          if (s = Qs(t), a !== null) {
            if (e === null) {
              if (!s) throw Error(u(318));
              if (e = t.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(u(557));
              e[Jt] = t;
            } else
              rs(), (t.flags & 128) === 0 && (t.memoizedState = null), t.flags |= 4;
            Ct(t), e = !1;
          } else
            a = Xo(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = a), e = !0;
          if (!e)
            return t.flags & 256 ? (Ca(t), t) : (Ca(t), null);
          if ((t.flags & 128) !== 0)
            throw Error(u(558));
        }
        return Ct(t), null;
      case 13:
        if (s = t.memoizedState, e === null || e.memoizedState !== null && e.memoizedState.dehydrated !== null) {
          if (n = Qs(t), s !== null && s.dehydrated !== null) {
            if (e === null) {
              if (!n) throw Error(u(318));
              if (n = t.memoizedState, n = n !== null ? n.dehydrated : null, !n) throw Error(u(317));
              n[Jt] = t;
            } else
              rs(), (t.flags & 128) === 0 && (t.memoizedState = null), t.flags |= 4;
            Ct(t), n = !1;
          } else
            n = Xo(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = n), n = !0;
          if (!n)
            return t.flags & 256 ? (Ca(t), t) : (Ca(t), null);
        }
        return Ca(t), (t.flags & 128) !== 0 ? (t.lanes = a, t) : (a = s !== null, e = e !== null && e.memoizedState !== null, a && (s = t.child, n = null, s.alternate !== null && s.alternate.memoizedState !== null && s.alternate.memoizedState.cachePool !== null && (n = s.alternate.memoizedState.cachePool.pool), i = null, s.memoizedState !== null && s.memoizedState.cachePool !== null && (i = s.memoizedState.cachePool.pool), i !== n && (s.flags |= 2048)), a !== e && a && (t.child.flags |= 8192), Cc(t, t.updateQueue), Ct(t), null);
      case 4:
        return I(), e === null && gu(t.stateNode.containerInfo), t.flags |= 67108864, Ct(t), null;
      case 10:
        return gl(t.type), Ct(t), null;
      case 19:
        if (cr(t), s = t.memoizedState, s === null) return Ct(t), null;
        if (n = (t.flags & 128) !== 0, i = s.rendering, i === null)
          if (n) Pn(s, !1);
          else {
            if (Ot !== 0 || e !== null && (e.flags & 128) !== 0)
              for (e = t.child; e !== null; ) {
                if (i = uc(e), i !== null) {
                  for (t.flags |= 128, Pn(s, !1), e = i.updateQueue, t.updateQueue = e, Cc(t, e), t.subtreeFlags = 0, e = a, a = t.child; a !== null; )
                    yf(a, e), a = a.sibling;
                  return Kn(
                    t,
                    ea.current & 1 | 2
                  ), et && pl(t, s.treeForkCount), t.child;
                }
                e = e.sibling;
              }
            s.tail !== null && lt() > qc && (t.flags |= 128, n = !0, Pn(s, !1), t.lanes = 4194304);
          }
        else {
          if (!n)
            if (e = uc(i), e !== null) {
              if (t.flags |= 128, n = !0, e = e.updateQueue, t.updateQueue = e, Cc(t, e), Pn(s, !0), s.tail === null && s.tailMode !== "collapsed" && s.tailMode !== "visible" && !i.alternate && !et)
                return Ct(t), null;
            } else
              2 * lt() - s.renderingStartTime > qc && a !== 536870912 && (t.flags |= 128, n = !0, Pn(s, !1), t.lanes = 4194304);
          s.isBackwards ? (i.sibling = t.child, t.child = i) : (e = s.last, e !== null ? e.sibling = i : t.child = i, s.last = i);
        }
        if (s.tail !== null) {
          e = s.tail;
          e: {
            for (a = e; a !== null; ) {
              if (a.alternate !== null) {
                a = !1;
                break e;
              }
              a = a.sibling;
            }
            a = !0;
          }
          return s.rendering = e, s.tail = e.sibling, s.renderingStartTime = lt(), e.sibling = null, i = ea.current, i = n ? i & 1 | 2 : i & 1, s.tailMode === "visible" || s.tailMode === "collapsed" || !a || et ? Kn(t, i) : (a = i, Le(Pt, t), Le(ea, a), na === null && (na = t)), et && pl(t, s.treeForkCount), e;
        }
        return Ct(t), null;
      case 22:
      case 23:
        return Ca(t), nr(), s = t.memoizedState !== null, e !== null ? e.memoizedState !== null !== s && (t.flags |= 8192) : s && (t.flags |= 8192), s ? (a & 536870912) !== 0 && (t.flags & 128) === 0 && (Ct(t), t.subtreeFlags & 6 && (t.flags |= 8192)) : Ct(t), a = t.updateQueue, a !== null && Cc(t, a.retryQueue), a = null, e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (a = e.memoizedState.cachePool.pool), s = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (s = t.memoizedState.cachePool.pool), s !== a && (t.flags |= 2048), e !== null && me(hs), null;
      case 24:
        return a = null, e !== null && (a = e.memoizedState.cache), t.memoizedState.cache !== a && (t.flags |= 2048), gl(Bt), Ct(t), null;
      case 25:
        return null;
      case 30:
        return t.flags |= 33554432, Ct(t), null;
    }
    throw Error(u(156, t.tag));
  }
  function jv(e, t) {
    switch (Vo(t), t.tag) {
      case 1:
        return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
      case 3:
        return gl(Bt), I(), e = t.flags, (e & 65536) !== 0 && (e & 128) === 0 ? (t.flags = e & -65537 | 128, t) : null;
      case 26:
      case 27:
      case 5:
        return fe(t), null;
      case 31:
        if (t.memoizedState !== null) {
          if (Ca(t), t.alternate === null)
            throw Error(u(340));
          rs();
        }
        return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
      case 13:
        if (Ca(t), e = t.memoizedState, e !== null && e.dehydrated !== null) {
          if (t.alternate === null)
            throw Error(u(340));
          rs();
        }
        return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
      case 19:
        return cr(t), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, e = t.memoizedState, e !== null && (e.rendering = null, e.tail = null), t.flags |= 4, t) : null;
      case 4:
        return I(), null;
      case 10:
        return gl(t.type), null;
      case 22:
      case 23:
        return Ca(t), nr(), e !== null && me(hs), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
      case 24:
        return gl(Bt), null;
      case 25:
        return null;
      default:
        return null;
    }
  }
  function Qm(e, t) {
    switch (Vo(t), t.tag) {
      case 3:
        gl(Bt), I();
        break;
      case 26:
      case 27:
      case 5:
        fe(t);
        break;
      case 4:
        I();
        break;
      case 31:
        t.memoizedState !== null && Ca(t);
        break;
      case 13:
        Ca(t);
        break;
      case 19:
        cr(t);
        break;
      case 10:
        gl(t.type);
        break;
      case 22:
      case 23:
        Ca(t), nr(), e !== null && me(hs);
        break;
      case 24:
        gl(Bt);
    }
  }
  function ei(e, t) {
    try {
      var a = t.updateQueue, s = a !== null ? a.lastEffect : null;
      if (s !== null) {
        var n = s.next;
        a = n;
        do {
          if ((a.tag & e) === e) {
            s = void 0;
            var i = a.create, o = a.inst;
            s = i(), o.destroy = s;
          }
          a = a.next;
        } while (a !== n);
      }
    } catch (m) {
      yt(t, t.return, m);
    }
  }
  function Hl(e, t, a) {
    try {
      var s = t.updateQueue, n = s !== null ? s.lastEffect : null;
      if (n !== null) {
        var i = n.next;
        s = i;
        do {
          if ((s.tag & e) === e) {
            var o = s.inst, m = o.destroy;
            if (m !== void 0) {
              o.destroy = void 0, n = t;
              var k = a, K = m;
              try {
                K();
              } catch (se) {
                yt(
                  n,
                  k,
                  se
                );
              }
            }
          }
          s = s.next;
        } while (s !== i);
      }
    } catch (se) {
      yt(t, t.return, se);
    }
  }
  function Vm(e) {
    var t = e.updateQueue;
    if (t !== null) {
      var a = e.stateNode;
      try {
        Df(t, a);
      } catch (s) {
        yt(e, e.return, s);
      }
    }
  }
  function Im(e, t, a) {
    a.props = xs(
      e.type,
      e.memoizedProps
    ), a.state = e.memoizedState;
    try {
      a.componentWillUnmount();
    } catch (s) {
      yt(e, t, s);
    }
  }
  function el(e, t) {
    try {
      var a = e.ref;
      if (a !== null) {
        switch (e.tag) {
          case 26:
          case 27:
          case 5:
            var s = e.stateNode;
            break;
          case 30:
            var n = e.stateNode, i = fl(e.memoizedProps, n);
            (n.ref === null || n.ref.name !== i) && (n.ref = Ph(i)), s = n.ref;
            break;
          case 7:
            if (e.stateNode === null) {
              var o = new Ma(e);
              v(
                e.child,
                !1,
                dx,
                o,
                void 0,
                void 0
              ), e.stateNode = o;
            }
            s = e.stateNode;
            break;
          default:
            s = e.stateNode;
        }
        typeof a == "function" ? e.refCleanup = a(s) : a.current = s;
      }
    } catch (m) {
      yt(e, t, m);
    }
  }
  function ta(e, t) {
    var a = e.ref, s = e.refCleanup;
    if (a !== null)
      if (typeof s == "function")
        try {
          s();
        } catch (n) {
          yt(e, t, n);
        } finally {
          e.refCleanup = null, e = e.alternate, e != null && (e.refCleanup = null);
        }
      else if (typeof a == "function")
        try {
          a(null);
        } catch (n) {
          yt(e, t, n);
        }
      else a.current = null;
  }
  function kc(e, t) {
    if ((e.tag === 5 || e.tag === 27 || e.tag === 6) && e.alternate === null && t !== null)
      for (var a = 0; a < t.length; a++)
        np(
          e.stateNode,
          t[a]
        );
  }
  function Xm(e) {
    for (var t = e.return; t !== null && (Lr(t) && np(e.stateNode, t.stateNode), !qr(t)); )
      t = t.return;
  }
  function ti(e) {
    for (var t = e.return; t !== null && (Lr(t) && fx(e.stateNode, t.stateNode), !qr(t)); )
      t = t.return;
  }
  function qr(e) {
    return e.tag === 5 || e.tag === 3 || e.tag === 27;
  }
  function Lr(e) {
    return e && e.tag === 7 && e.stateNode !== null;
  }
  function Br(e) {
    var t = e.type, a = e.memoizedProps, s = e.stateNode;
    try {
      e: switch (t) {
        case "button":
        case "input":
        case "select":
        case "textarea":
          a.autoFocus && s.focus();
          break e;
        case "img":
          a.src ? s.src = a.src : a.srcSet && (s.srcset = a.srcSet);
      }
    } catch (n) {
      yt(e, e.return, n);
    }
  }
  function Hr(e, t, a) {
    try {
      var s = e.stateNode;
      Xv(s, e.type, a, t), s[ha] = t;
    } catch (n) {
      yt(e, e.return, n);
    }
  }
  function Km(e) {
    return e.tag === 5 || e.tag === 3 || e.tag === 26 || e.tag === 27 && Xl(e.type) || e.tag === 4;
  }
  function $r(e) {
    e: for (; ; ) {
      for (; e.sibling === null; ) {
        if (e.return === null || Km(e.return)) return null;
        e = e.return;
      }
      for (e.sibling.return = e.return, e = e.sibling; e.tag !== 5 && e.tag !== 6 && e.tag !== 18; ) {
        if (e.tag === 27 && Xl(e.type) || e.flags & 2 || e.child === null || e.tag === 4) continue e;
        e.child.return = e, e = e.child;
      }
      if (!(e.flags & 2)) return e.stateNode;
    }
  }
  function Yr(e, t, a, s) {
    var n = e.tag;
    if (n === 5 || n === 6)
      n = e.stateNode, t ? (a.nodeType === 9 ? a.body : a.nodeName === "HTML" ? a.ownerDocument.body : a).insertBefore(n, t) : (t = a.nodeType === 9 ? a.body : a.nodeName === "HTML" ? a.ownerDocument.body : a, t.appendChild(n), a = a._reactRootContainer, a != null || t.onclick !== null || (t.onclick = Ja)), kc(e, s), dt = !0;
    else if (n !== 4 && (n === 27 && (kc(e, s), s = null, Xl(e.type) && (a = e.stateNode, t = null)), e = e.child, e !== null))
      for (Yr(
        e,
        t,
        a,
        s
      ), e = e.sibling; e !== null; )
        Yr(
          e,
          t,
          a,
          s
        ), e = e.sibling;
  }
  function zc(e, t, a, s) {
    var n = e.tag;
    if (n === 5 || n === 6)
      n = e.stateNode, t ? a.insertBefore(n, t) : a.appendChild(n), kc(e, s), dt = !0;
    else if (n !== 4 && (n === 27 && (kc(e, s), s = null, Xl(e.type) && (a = e.stateNode)), e = e.child, e !== null))
      for (zc(
        e,
        t,
        a,
        s
      ), e = e.sibling; e !== null; )
        zc(
          e,
          t,
          a,
          s
        ), e = e.sibling;
  }
  function Zm(e) {
    var t = e.stateNode, a = e.memoizedProps;
    try {
      for (var s = e.type, n = t.attributes; n.length; )
        t.removeAttributeNode(n[0]);
      aa(t, s, a), t[Jt] = e, t[ha] = a;
    } catch (i) {
      yt(e, e.return, i);
    }
  }
  var _c = !1, ka = null;
  function Wm(e) {
    (e.tag === 30 || (e.subtreeFlags & 33554432) !== 0) && (_c = !0);
  }
  var tl = null;
  function Jm() {
    var e = tl;
    return tl = null, e;
  }
  var ya = 0;
  function Fs(e, t, a, s, n) {
    return ya = 0, Fm(
      e.child,
      t,
      a,
      s,
      n
    );
  }
  function Fm(e, t, a, s, n) {
    for (var i = !1; e !== null; ) {
      if (e.tag === 5) {
        var o = e.stateNode;
        if (s !== null) {
          var m = Cu(o);
          s.push(m), m.view && (i = !0);
        } else
          i || Cu(o).view && (i = !0);
        _c = !0, Jh(
          o,
          ya === 0 ? t : t + "_" + ya,
          a
        ), ya++;
      } else (e.tag !== 22 || e.memoizedState === null) && (e.tag === 30 && n || Fm(
        e.child,
        t,
        a,
        s,
        n
      ) && (i = !0));
      e = e.sibling;
    }
    return i;
  }
  function al(e, t) {
    for (; e !== null; )
      e.tag === 5 ? Fh(e.stateNode, e.memoizedProps) : (e.tag !== 22 || e.memoizedState === null) && (e.tag === 30 && t || al(
        e.child,
        t
      )), e = e.sibling;
  }
  function Tc(e) {
    if ((e.subtreeFlags & 18874368) !== 0)
      for (e = e.child; e !== null; ) {
        if ((e.tag !== 22 || e.memoizedState === null) && (Tc(e), e.tag === 30 && (e.flags & 18874368) !== 0 && e.stateNode.paired)) {
          var t = e.memoizedProps;
          if (t.name == null || t.name === "auto")
            throw Error(u(544));
          var a = t.name;
          t = ml(t.default, t.share), t !== "none" && (Fs(
            e,
            a,
            t,
            null,
            !1
          ) || al(e.child, !1));
        }
        e = e.sibling;
      }
  }
  function Gr(e, t) {
    if (e.tag === 30) {
      var a = e.stateNode, s = e.memoizedProps, n = fl(s, a), i = ml(
        s.default,
        a.paired ? s.share : s.enter
      );
      i !== "none" ? Fs(e, n, i, null, !1) ? (Tc(e), a.paired || t || cn(e, s.onEnter)) : al(e.child, !1) : Tc(e);
    } else if ((e.subtreeFlags & 33554432) !== 0)
      for (e = e.child; e !== null; )
        Gr(e, t), e = e.sibling;
    else Tc(e);
  }
  function Qr(e) {
    if (ka !== null && ka.size !== 0) {
      var t = ka;
      if ((e.subtreeFlags & 18874368) !== 0)
        for (e = e.child; e !== null; ) {
          if (e.tag !== 22 || e.memoizedState === null) {
            if (e.tag === 30 && (e.flags & 18874368) !== 0) {
              var a = e.memoizedProps, s = a.name;
              if (s != null && s !== "auto") {
                var n = t.get(s);
                if (n !== void 0) {
                  var i = ml(
                    a.default,
                    a.share
                  );
                  if (i !== "none" && (Fs(
                    e,
                    s,
                    i,
                    null,
                    !1
                  ) ? (i = e.stateNode, n.paired = i, i.paired = n, cn(e, a.onShare)) : al(e.child, !1)), t.delete(s), t.size === 0) break;
                }
              }
            }
            Qr(e);
          }
          e = e.sibling;
        }
    }
  }
  function Vr(e) {
    if (e.tag === 30) {
      var t = e.memoizedProps, a = fl(t, e.stateNode), s = ka !== null ? ka.get(a) : void 0, n = ml(
        t.default,
        s !== void 0 ? t.share : t.exit
      );
      n !== "none" && (Fs(e, a, n, null, !1) ? s !== void 0 ? (n = e.stateNode, s.paired = n, n.paired = s, ka.delete(a), cn(e, t.onShare)) : cn(e, t.onExit) : al(e.child, !1)), ka !== null && Qr(e);
    } else if ((e.subtreeFlags & 33554432) !== 0)
      for (e = e.child; e !== null; )
        Vr(e), e = e.sibling;
    else
      ka !== null && Qr(e);
  }
  function Pm(e) {
    for (e = e.child; e !== null; ) {
      if (e.tag === 30) {
        var t = e.memoizedProps, a = fl(t, e.stateNode);
        t = ml(t.default, t.update), e.flags &= -5, t !== "none" && Fs(
          e,
          a,
          t,
          e.memoizedState = [],
          !1
        );
      } else
        (e.subtreeFlags & 33554432) !== 0 && Pm(e);
      e = e.sibling;
    }
  }
  function Ir(e) {
    if ((e.subtreeFlags & 18874368) !== 0)
      for (e = e.child; e !== null; ) {
        if (e.tag !== 22 || e.memoizedState === null) {
          if (e.tag === 30 && (e.flags & 18874368) !== 0) {
            var t = e.stateNode;
            t.paired !== null && (t.paired = null, al(e.child, !1));
          }
          Ir(e);
        }
        e = e.sibling;
      }
  }
  function Mc(e) {
    if (e.tag === 30)
      e.stateNode.paired = null, al(e.child, !1), Ir(e);
    else if ((e.subtreeFlags & 33554432) !== 0)
      for (e = e.child; e !== null; )
        Mc(e), e = e.sibling;
    else Ir(e);
  }
  function eh(e) {
    for (e = e.child; e !== null; )
      e.tag === 30 ? al(e.child, !1) : (e.subtreeFlags & 33554432) !== 0 && eh(e), e = e.sibling;
  }
  function Xr(e, t, a, s, n, i, o) {
    for (var m = !1; t !== null; ) {
      if (t.tag === 5) {
        var k = t.stateNode;
        if (i !== null && ya < i.length) {
          var K = i[ya], se = Cu(k);
          (K.view || se.view) && (m = !0);
          var ye;
          if (ye = (e.flags & 4) === 0)
            if (se.clip) ye = !0;
            else {
              ye = K.rect;
              var V = se.rect;
              ye = ye.y !== V.y || ye.x !== V.x || ye.height !== V.height || ye.width !== V.width;
            }
          ye && (e.flags |= 4), se.abs ? se = !K.abs : (K = K.rect, se = se.rect, se = K.height !== se.height || K.width !== se.width), se && (e.flags |= 32);
        } else e.flags |= 32;
        (e.flags & 4) !== 0 && Jh(
          k,
          ya === 0 ? a : a + "_" + ya,
          n
        ), m && (e.flags & 4) !== 0 || (tl === null && (tl = []), tl.push(
          k,
          ya === 0 ? s : s + "_" + ya,
          t.memoizedProps
        )), ya++;
      } else (t.tag !== 22 || t.memoizedState === null) && (t.tag === 30 && o ? e.flags |= t.flags & 32 : Xr(
        e,
        t.child,
        a,
        s,
        n,
        i,
        o
      ) && (m = !0));
      t = t.sibling;
    }
    return m;
  }
  function th(e, t) {
    for (e = e.child; e !== null; ) {
      if (e.tag === 30) {
        var a = e.memoizedProps, s = e.stateNode, n = fl(a, s), i = ml(a.default, a.update), o;
        o = e.memoizedState, e.memoizedState = null, s = e;
        var m = e.child;
        ya = 0, n = Xr(
          s,
          m,
          n,
          n,
          i,
          o,
          !1
        ), (e.flags & 4) !== 0 && n && cn(e, a.onUpdate);
      } else
        (e.subtreeFlags & 33554432) !== 0 && th(e);
      e = e.sibling;
    }
  }
  var Zt = !1, mt = !1, ll = !1, Kr = !1, ah = typeof WeakSet == "function" ? WeakSet : Set, Wt = null, sl = !1, ai = !1, Ec = !1, Zr = !1;
  function bv(e, t, a) {
    if (e = e.containerInfo, wu = gn, e = nf(e), Ro(e)) {
      if ("selectionStart" in e)
        var s = {
          start: e.selectionStart,
          end: e.selectionEnd
        };
      else
        e: {
          s = (s = e.ownerDocument) && s.defaultView || window;
          var n = s.getSelection && s.getSelection();
          if (n && n.rangeCount !== 0) {
            s = n.anchorNode;
            var i = n.anchorOffset, o = n.focusNode;
            n = n.focusOffset;
            try {
              s.nodeType, o.nodeType;
            } catch {
              s = null;
              break e;
            }
            var m = 0, k = -1, K = -1, se = 0, ye = 0, V = e, te = null;
            t: for (; ; ) {
              for (var Te; V !== s || i !== 0 && V.nodeType !== 3 || (k = m + i), V !== o || n !== 0 && V.nodeType !== 3 || (K = m + n), V.nodeType === 3 && (m += V.nodeValue.length), (Te = V.firstChild) !== null; )
                te = V, V = Te;
              for (; ; ) {
                if (V === e) break t;
                if (te === s && ++se === i && (k = m), te === o && ++ye === n && (K = m), (Te = V.nextSibling) !== null) break;
                V = te, te = V.parentNode;
              }
              V = Te;
            }
            s = k === -1 || K === -1 ? null : { start: k, end: K };
          } else s = null;
        }
      s = s || { start: 0, end: 0 };
    } else s = null;
    for (ju = { focusedElem: e, selectionRange: s }, gn = !1, a = (a & 335544064) === a, Wt = t, t = a ? 9270 : 1024; Wt !== null; ) {
      if (e = Wt, a && (s = e.deletions, s !== null))
        for (i = 0; i < s.length; i++)
          a && Vr(s[i]);
      if (e.alternate === null && (e.flags & 2) !== 0)
        a && Wm(e), Ac(a);
      else {
        if (e.tag === 22) {
          if (s = e.alternate, e.memoizedState !== null) {
            s !== null && s.memoizedState === null && a && Vr(s), Ac(a);
            continue;
          } else if (s !== null && s.memoizedState !== null) {
            a && Wm(e), Ac(a);
            continue;
          }
        }
        s = e.child, (e.subtreeFlags & t) !== 0 && s !== null ? (s.return = e, Wt = s) : (a && Pm(e), Ac(a));
      }
    }
    ka = null;
  }
  function Ac(e) {
    for (; Wt !== null; ) {
      var t = Wt, a = e, s = t.alternate, n = t.flags;
      switch (t.tag) {
        case 0:
        case 11:
        case 15:
          break;
        case 1:
          if ((n & 1024) !== 0 && s !== null) {
            a = void 0, n = s.memoizedProps, s = s.memoizedState;
            var i = t.stateNode;
            try {
              var o = xs(
                t.type,
                n
              );
              a = i.getSnapshotBeforeUpdate(
                o,
                s
              ), i.__reactInternalSnapshotBeforeUpdate = a;
            } catch (m) {
              yt(t, t.return, m);
            }
          }
          break;
        case 3:
          if ((n & 1024) !== 0) {
            if (s = t.stateNode.containerInfo, a = s.nodeType, a === 9)
              _u(s);
            else if (a === 1)
              switch (s.nodeName) {
                case "HEAD":
                case "HTML":
                case "BODY":
                  _u(s);
                  break;
                default:
                  s.textContent = "";
              }
          }
          break;
        case 5:
        case 26:
        case 27:
        case 6:
        case 4:
        case 17:
          break;
        case 30:
          a && s !== null && (a = fl(
            s.memoizedProps,
            s.stateNode
          ), n = t.memoizedProps, n = ml(n.default, n.update), n !== "none" && Fs(
            s,
            a,
            n,
            s.memoizedState = [],
            !0
          ));
          break;
        default:
          if ((n & 1024) !== 0) throw Error(u(163));
      }
      if (s = t.sibling, s !== null) {
        s.return = t.return, Wt = s;
        break;
      }
      Wt = t.return;
    }
  }
  function lh(e, t, a) {
    var s = a.flags;
    switch (a.tag) {
      case 0:
      case 11:
      case 15:
        nl(e, a), s & 4 && ei(5, a);
        break;
      case 1:
        if (nl(e, a), s & 4)
          if (e = a.stateNode, t === null)
            try {
              e.componentDidMount();
            } catch (o) {
              yt(a, a.return, o);
            }
          else {
            var n = xs(
              a.type,
              t.memoizedProps
            );
            t = t.memoizedState;
            try {
              e.componentDidUpdate(
                n,
                t,
                e.__reactInternalSnapshotBeforeUpdate
              );
            } catch (o) {
              yt(
                a,
                a.return,
                o
              );
            }
          }
        s & 64 && Vm(a), s & 512 && el(a, a.return);
        break;
      case 3:
        if (nl(e, a), s & 64 && (e = a.updateQueue, e !== null)) {
          if (t = null, a.child !== null)
            switch (a.child.tag) {
              case 27:
              case 5:
                t = a.child.stateNode;
                break;
              case 1:
                t = a.child.stateNode;
            }
          try {
            Df(e, t);
          } catch (o) {
            yt(a, a.return, o);
          }
        }
        break;
      case 27:
        t === null && s & 4 && Zm(a);
      case 26:
      case 5:
        nl(e, a), t === null && s & 4 && Br(a), s & 512 && el(a, a.return);
        break;
      case 12:
        nl(e, a);
        break;
      case 31:
        nl(e, a), s & 4 && ch(e, a);
        break;
      case 13:
        nl(e, a), s & 4 && oh(e, a), s & 64 && (e = a.memoizedState, e !== null && (e = e.dehydrated, e !== null && (a = Dv.bind(
          null,
          a
        ), px(e, a))));
        break;
      case 22:
        if (s = a.memoizedState !== null || Zt, !s) {
          var i = t !== null && t.memoizedState !== null || mt;
          t = Zt, n = mt, Zt = s, (mt = i) && !n ? (s = 2, (a.subtreeFlags & 8772) !== 0 && (s |= 1), Xa(
            e,
            a,
            s
          )) : nl(e, a), Zt = t, mt = n;
        }
        break;
      case 30:
        nl(e, a), s & 512 && el(a, a.return);
        break;
      case 7:
        s & 512 && el(a, a.return);
      default:
        nl(e, a);
    }
  }
  function Wr(e, t) {
    for (e = e.child; e !== null; )
      sh(e, t), e = e.sibling;
  }
  function sh(e, t) {
    switch (e.tag) {
      case 5:
      case 26:
        try {
          var a = e.stateNode;
          if (t) {
            var s = a.style;
            typeof s.setProperty == "function" ? s.setProperty("display", "none", "important") : s.display = "none";
          } else {
            var n = e.stateNode, i = e.memoizedProps.style, o = i != null && i.hasOwnProperty("display") ? i.display : null;
            n.style.display = o == null || typeof o == "boolean" ? "" : ("" + o).trim();
          }
        } catch (k) {
          yt(e, e.return, k);
        }
        Jr(e, t);
        break;
      case 6:
        try {
          e.stateNode.nodeValue = t ? "" : e.memoizedProps, dt = !0;
        } catch (k) {
          yt(e, e.return, k);
        }
        break;
      case 18:
        try {
          var m = e.stateNode;
          t ? Wh(m, !0) : Wh(e.stateNode, !1);
        } catch (k) {
          yt(e, e.return, k);
        }
        break;
      case 22:
      case 23:
        e.memoizedState === null && Wr(e, t);
        break;
      default:
        Wr(e, t);
    }
  }
  function Jr(e, t) {
    if (e.subtreeFlags & 67108864)
      for (e = e.child; e !== null; ) {
        e: {
          var a = e, s = t;
          switch (a.tag) {
            case 4:
              sh(a, s);
              break e;
            case 22:
              a.memoizedState === null && Jr(a, s);
              break e;
            default:
              Jr(a, s);
          }
        }
        e = e.sibling;
      }
  }
  function nh(e) {
    var t = e.alternate;
    t !== null && (e.alternate = null, nh(t)), e.child = null, e.deletions = null, e.sibling = null, e.tag === 5 && (t = e.stateNode, t !== null && qi(t)), e.stateNode = null, e.return = null, e.dependencies = null, e.memoizedProps = null, e.memoizedState = null, e.pendingProps = null, e.stateNode = null, e.updateQueue = null;
  }
  var Tt = null, ga = !1;
  function Va(e, t, a) {
    for (a = a.child; a !== null; )
      ih(e, t, a), a = a.sibling;
  }
  function ih(e, t, a) {
    if (re && typeof re.onCommitFiberUnmount == "function")
      try {
        re.onCommitFiberUnmount(T, a);
      } catch {
      }
    switch (a.tag) {
      case 26:
        mt || ta(a, t), Va(
          e,
          t,
          a
        ), a.memoizedState ? a.memoizedState.count-- : a.stateNode && !mt && (a = a.stateNode, a.parentNode.removeChild(a));
        break;
      case 27:
        mt || ta(a, t), ti(a);
        var s = Tt, n = ga;
        Xl(a.type) && (Tt = a.stateNode, ga = !1), Va(
          e,
          t,
          a
        ), up(
          a.stateNode,
          a.type,
          a.memoizedProps
        ), Tt = s, ga = n;
        break;
      case 5:
        mt || ta(a, t), ti(a);
      case 6:
        if (a.tag === 6 && ti(a), s = Tt, n = ga, Tt = null, Va(
          e,
          t,
          a
        ), Tt = s, ga = n, Tt !== null)
          if (ga)
            try {
              (Tt.nodeType === 9 ? Tt.body : Tt.nodeName === "HTML" ? Tt.ownerDocument.body : Tt).removeChild(a.stateNode), dt = !0;
            } catch (i) {
              yt(
                a,
                t,
                i
              );
            }
          else
            try {
              Tt.removeChild(a.stateNode), dt = !0;
            } catch (i) {
              yt(
                a,
                t,
                i
              );
            }
        break;
      case 18:
        Tt !== null && (ga ? (e = Tt, Zh(
          e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e,
          a.stateNode
        ), vn(e)) : Zh(Tt, a.stateNode));
        break;
      case 4:
        s = Tt, n = ga, Tt = a.stateNode.containerInfo, ga = !0, Va(
          e,
          t,
          a
        ), Tt = s, ga = n;
        break;
      case 0:
      case 11:
      case 14:
      case 15:
        Hl(2, a, t), mt || Hl(4, a, t), Va(
          e,
          t,
          a
        );
        break;
      case 1:
        mt || (ta(a, t), s = a.stateNode, typeof s.componentWillUnmount == "function" && Im(
          a,
          t,
          s
        )), Va(
          e,
          t,
          a
        );
        break;
      case 21:
        Va(
          e,
          t,
          a
        );
        break;
      case 22:
        mt = (s = mt) || a.memoizedState !== null, Va(
          e,
          t,
          a
        ), mt = s;
        break;
      case 30:
        ta(a, t), Va(
          e,
          t,
          a
        );
        break;
      case 7:
        mt || ta(a, t), Va(
          e,
          t,
          a
        );
        break;
      default:
        Va(
          e,
          t,
          a
        );
    }
  }
  function ch(e, t) {
    if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null))) {
      e = e.dehydrated;
      try {
        vn(e);
      } catch (a) {
        yt(t, t.return, a);
      }
    }
  }
  function oh(e, t) {
    if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null && (e = e.dehydrated, e !== null))))
      try {
        vn(e);
      } catch (a) {
        yt(t, t.return, a);
      }
  }
  function Nv(e) {
    switch (e.tag) {
      case 31:
      case 13:
      case 19:
        var t = e.stateNode;
        return t === null && (t = e.stateNode = new ah()), t;
      case 22:
        return e = e.stateNode, t = e._retryCache, t === null && (t = e._retryCache = new ah()), t;
      default:
        throw Error(u(435, e.tag));
    }
  }
  function Oc(e, t) {
    var a = Nv(e);
    t.forEach(function(s) {
      if (!a.has(s)) {
        a.add(s);
        var n = Rv.bind(null, e, s);
        s.then(n, n);
      }
    });
  }
  function ua(e, t, a) {
    var s = t.deletions;
    if (s !== null)
      for (var n = 0; n < s.length; n++) {
        var i = s[n], o = e, m = t, k = m;
        e: for (; k !== null; ) {
          switch (k.tag) {
            case 27:
              if (Xl(k.type)) {
                Tt = k.stateNode, ga = !1;
                break e;
              }
              break;
            case 5:
              Tt = k.stateNode, ga = !1;
              break e;
            case 3:
            case 4:
              Tt = k.stateNode.containerInfo, ga = !0;
              break e;
          }
          k = k.return;
        }
        if (Tt === null) throw Error(u(160));
        ih(o, m, i), Tt = null, ga = !1, o = i.alternate, o !== null && (o.return = null), i.return = null;
      }
    if (t.subtreeFlags & 13886)
      for (t = t.child; t !== null; )
        rh(t, e, a), t = t.sibling;
  }
  var Ia = null;
  function rh(e, t, a) {
    var s = e.alternate, n = e.flags;
    switch (e.tag) {
      case 0:
      case 11:
      case 14:
      case 15:
        if (n & 4 && (s = e.updateQueue, s = s !== null ? s.events : null, s !== null))
          for (var i = 0; i < s.length; i++) {
            var o = s[i];
            o.ref.impl = o.nextImpl;
          }
        ua(t, e, a), da(e), n & 4 && (Hl(3, e, e.return), ei(3, e), Hl(5, e, e.return));
        break;
      case 1:
        ua(t, e, a), da(e), n & 512 && (mt || s === null || ta(s, s.return)), n & 64 && Zt && (e = e.updateQueue, e !== null && (t = e.callbacks, t !== null && (a = e.shared.hiddenCallbacks, e.shared.hiddenCallbacks = a === null ? t : a.concat(t))));
        break;
      case 26:
        if (i = Ia, ua(t, e, a), da(e), n & 512 && (mt || s === null || ta(s, s.return)), n & 4)
          if (n = s !== null ? s.memoizedState : null, a = e.memoizedState, s === null)
            if (a === null)
              if (e.stateNode === null)
                if (Zt)
                  e.stateNode = Ih(
                    e.type,
                    e.memoizedProps,
                    t.containerInfo,
                    e
                  );
                else {
                  e: {
                    t = e.type, a = e.memoizedProps, n = i.ownerDocument || i;
                    t: switch (t) {
                      case "title":
                        s = n.getElementsByTagName("title")[0], (!s || s[_n] || s[Jt] || s.namespaceURI === "http://www.w3.org/2000/svg" || s.hasAttribute("itemprop")) && (s = n.createElement(t), n.head.insertBefore(
                          s,
                          n.querySelector("head > title")
                        )), aa(s, t, a), s[Jt] = e, Xt(s), t = s;
                        break e;
                      case "link":
                        if (i = yp(
                          "link",
                          "href",
                          n
                        ).get(t + (a.href || ""))) {
                          for (o = 0; o < i.length; o++)
                            if (s = i[o], s.getAttribute("href") === (a.href == null || a.href === "" ? null : a.href) && s.getAttribute("rel") === (a.rel == null ? null : a.rel) && s.getAttribute("title") === (a.title == null ? null : a.title) && s.getAttribute("crossorigin") === (a.crossOrigin == null ? null : a.crossOrigin)) {
                              i.splice(o, 1);
                              break t;
                            }
                        }
                        s = n.createElement(t), aa(s, t, a), n.head.appendChild(s);
                        break;
                      case "meta":
                        if (i = yp(
                          "meta",
                          "content",
                          n
                        ).get(t + (a.content || ""))) {
                          for (o = 0; o < i.length; o++)
                            if (s = i[o], s.getAttribute("content") === (a.content == null ? null : "" + a.content) && s.getAttribute("name") === (a.name == null ? null : a.name) && s.getAttribute("property") === (a.property == null ? null : a.property) && s.getAttribute("http-equiv") === (a.httpEquiv == null ? null : a.httpEquiv) && s.getAttribute("charset") === (a.charSet == null ? null : a.charSet)) {
                              i.splice(o, 1);
                              break t;
                            }
                        }
                        s = n.createElement(t), aa(s, t, a), n.head.appendChild(s);
                        break;
                      default:
                        throw Error(u(468, t));
                    }
                    s[Jt] = e, Xt(s), t = s;
                  }
                  e.stateNode = t;
                }
              else
                Zt || Ru(i, e.type, e.stateNode);
            else
              e.stateNode = pp(
                i,
                a,
                e.memoizedProps
              );
          else
            n !== a ? (n === null ? (t = s.stateNode, t === null || mt || t.parentNode.removeChild(t)) : n.count--, a === null ? Zt || Ru(i, e.type, e.stateNode) : pp(i, a, e.memoizedProps)) : a === null && e.stateNode !== null && Hr(
              e,
              e.memoizedProps,
              s.memoizedProps
            );
        break;
      case 27:
        ua(t, e, a), da(e), n & 512 && (mt || s === null || ta(s, s.return)), s !== null && n & 4 && Hr(
          e,
          e.memoizedProps,
          s.memoizedProps
        );
        break;
      case 5:
        if (i = ll, ll = !1, ua(t, e, a), ll = i, da(e), n & 512 && (mt || s === null || ta(s, s.return)), e.flags & 32) {
          t = e.stateNode;
          try {
            Ds(t, ""), dt = !0;
          } catch (se) {
            yt(e, e.return, se);
          }
        }
        n & 4 && e.stateNode != null && (t = e.memoizedProps, Hr(
          e,
          t,
          s !== null ? s.memoizedProps : t
        )), n & 1024 && (Kr = !0);
        break;
      case 6:
        if (ua(t, e, a), da(e), n & 4) {
          if (e.stateNode === null)
            throw Error(u(162));
          t = e.memoizedProps, a = e.stateNode;
          try {
            a.nodeValue = t, dt = !0;
          } catch (se) {
            yt(e, e.return, se);
          }
        }
        break;
      case 3:
        if (dt = !1, Kc = null, i = Ia, Ia = di(t.containerInfo), ua(t, e, a), Ia = i, da(e), n & 4 && s !== null && s.memoizedState.isDehydrated)
          try {
            vn(t.containerInfo);
          } catch (se) {
            yt(e, e.return, se);
          }
        Kr && (Kr = !1, uh(e)), dt = !1;
        break;
      case 4:
        n = ll, ll = Zt, s = Td(), i = Ia, Ia = di(
          e.stateNode.containerInfo
        ), ua(t, e, a), da(e), Ia = i, dt && ai && (Ec = !0), dt = s, ll = n;
        break;
      case 12:
        ua(t, e, a), da(e);
        break;
      case 31:
        ua(t, e, a), da(e), n & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Oc(e, t)));
        break;
      case 13:
        ua(t, e, a), da(e), e.child.flags & 8192 && e.memoizedState !== null != (s !== null && s.memoizedState !== null) && (Uc = lt()), n & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Oc(e, t)));
        break;
      case 22:
        i = e.memoizedState !== null, o = s !== null && s.memoizedState !== null;
        var m = Zt, k = mt, K = ll;
        Zt = m || i, ll = K || i, mt = k || o, ua(t, e, a), mt = k, ll = K, Zt = m, da(e), n & 8192 && (t = e.stateNode, t._visibility = i ? t._visibility & -2 : t._visibility | 1, !i || s === null || o || Zt || mt || (t = o || mt, a = Zt, s = mt, Zt = i || Zt, mt = t, $l(e, 2), Zt = a, mt = s), !i && ll || Wr(e, i)), n & 4 && (t = e.updateQueue, t !== null && (a = t.retryQueue, a !== null && (t.retryQueue = null, Oc(e, a))));
        break;
      case 19:
        ua(t, e, a), da(e), n & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, Oc(e, t)));
        break;
      case 30:
        n & 512 && (mt || s === null || ta(s, s.return)), n = Td(), i = ai, o = (a & 335544064) === a, m = e.memoizedProps, ai = o && ml(
          m.default,
          m.update
        ) !== "none", ua(t, e, a), da(e), o && s !== null && dt && (e.flags |= 4), ai = i, dt = n;
        break;
      case 21:
        break;
      case 7:
        n & 512 && (mt || s === null || ta(s, s.return)), s && s.stateNode !== null && (s.stateNode._fragmentFiber = e);
      default:
        ua(t, e, a), da(e);
    }
  }
  function da(e) {
    var t = e.flags;
    if (t & 2) {
      try {
        for (var a, s = e.return; s !== null; ) {
          if (Km(s)) {
            a = s;
            break;
          }
          s = s.return;
        }
        s = null;
        for (var n = e.return; n !== null; ) {
          if (Lr(n)) {
            var i = n.stateNode;
            s === null ? s = [i] : s.push(i);
          }
          if (qr(n)) break;
          n = n.return;
        }
        var o = s;
        if (a == null) throw Error(u(160));
        switch (a.tag) {
          case 27:
            var m = a.stateNode, k = $r(e);
            zc(
              e,
              k,
              m,
              o
            );
            break;
          case 5:
            var K = a.stateNode;
            a.flags & 32 && (Ds(K, ""), a.flags &= -33);
            var se = $r(e);
            zc(
              e,
              se,
              K,
              o
            );
            break;
          case 3:
          case 4:
            var ye = a.stateNode.containerInfo, V = $r(e);
            Yr(
              e,
              V,
              ye,
              o
            );
            break;
          default:
            throw Error(u(161));
        }
      } catch (te) {
        yt(e, e.return, te);
      }
      e.flags &= -3;
    }
    t & 4096 && (e.flags &= -4097);
  }
  function uh(e) {
    if (e.subtreeFlags & 1024)
      for (e = e.child; e !== null; ) {
        var t = e;
        uh(t), t.tag === 5 && t.flags & 1024 && (t = t.stateNode, gn = !0, t.reset(), gn = !1), e = e.sibling;
      }
  }
  function Ps(e, t) {
    if (t.subtreeFlags & 9270)
      for (t = t.child; t !== null; )
        dh(t, e), t = t.sibling;
    else th(t);
  }
  function dh(e, t) {
    var a = e.alternate;
    if (a === null) Gr(e, !1);
    else
      switch (e.tag) {
        case 3:
          if (Zr = sl = !1, Jm(), Ps(t, e), !sl && !Ec) {
            if (e = tl, e !== null)
              for (var s = 0; s < e.length; s += 3) {
                a = e[s];
                var n = e[s + 1];
                Fh(a, e[s + 2]), a = a.ownerDocument.documentElement, a !== null && a.animate(
                  { opacity: [0, 0], pointerEvents: ["none", "none"] },
                  {
                    duration: 0,
                    fill: "forwards",
                    pseudoElement: "::view-transition-group(" + n + ")"
                  }
                );
              }
            e = t.containerInfo, e = e.nodeType === 9 ? e.documentElement : e.ownerDocument.documentElement, e !== null && e.style.viewTransitionName === "" && (e.style.viewTransitionName = "none", e.animate(
              { opacity: [0, 0], pointerEvents: ["none", "none"] },
              {
                duration: 0,
                fill: "forwards",
                pseudoElement: "::view-transition-group(root)"
              }
            ), e.animate(
              { width: [0, 0], height: [0, 0] },
              {
                duration: 0,
                fill: "forwards",
                pseudoElement: "::view-transition"
              }
            )), Zr = !0;
          }
          tl = null;
          break;
        case 5:
          Ps(t, e);
          break;
        case 4:
          s = sl, sl = !1, Ps(t, e), sl && (Ec = !0), sl = s;
          break;
        case 22:
          e.memoizedState === null && (a.memoizedState !== null ? Gr(e, !1) : Ps(t, e));
          break;
        case 30:
          s = sl, n = Jm(), sl = !1, Ps(t, e), sl && (e.flags |= 4);
          var i = e.memoizedProps, o = e.stateNode;
          t = fl(i, o), o = fl(a.memoizedProps, o);
          var m = ml(i.default, i.update);
          m === "none" ? t = !1 : (i = a.memoizedState, a.memoizedState = null, a = e.child, ya = 0, t = Xr(
            e,
            a,
            t,
            o,
            m,
            i,
            !0
          ), ya !== (i === null ? 0 : i.length) && (e.flags |= 32)), (e.flags & 4) !== 0 && t ? (cn(
            e,
            e.memoizedProps.onUpdate
          ), tl = n) : n !== null && (n.push.apply(n, tl), tl = n), sl = (e.flags & 32) !== 0 ? !0 : s;
          break;
        default:
          Ps(t, e);
      }
  }
  function nl(e, t) {
    if (t.subtreeFlags & 8772)
      for (t = t.child; t !== null; )
        lh(e, t.alternate, t), t = t.sibling;
  }
  function $l(e, t) {
    for (e = e.child; e !== null; ) {
      var a = e, s = t;
      switch (a.tag) {
        case 0:
        case 11:
        case 14:
        case 15:
          Hl(4, a, a.return), $l(
            a,
            s
          );
          break;
        case 1:
          ta(a, a.return);
          var n = a.stateNode;
          typeof n.componentWillUnmount == "function" && Im(
            a,
            a.return,
            n
          ), $l(
            a,
            s
          );
          break;
        case 27:
          (s & 2) !== 0 && up(
            a.stateNode,
            a.type,
            a.memoizedProps
          );
        case 5:
          ta(a, a.return), a.tag !== 5 && a.tag !== 27 || ti(a), $l(
            a,
            s
          );
          break;
        case 6:
          ti(a);
          break;
        case 26:
          ta(a, a.return), n = a.stateNode, a.memoizedState !== null || n === null || mt || n.parentNode.removeChild(n), $l(
            a,
            s
          );
          break;
        case 22:
          a.memoizedState === null && $l(
            a,
            s
          );
          break;
        case 30:
          ta(a, a.return), $l(
            a,
            s
          );
          break;
        case 7:
          ta(a, a.return);
        default:
          $l(
            a,
            s
          );
      }
      e = e.sibling;
    }
  }
  function Xa(e, t, a) {
    for (a = (t.subtreeFlags & 8772) !== 0 ? a : a & -2, t = t.child; t !== null; ) {
      var s = t.alternate, n = e, i = t, o = i.flags, m = (a & 1) !== 0;
      switch (i.tag) {
        case 0:
        case 11:
        case 15:
          Xa(
            n,
            i,
            a
          ), ei(4, i);
          break;
        case 1:
          if (Xa(
            n,
            i,
            a
          ), s = i, n = s.stateNode, typeof n.componentDidMount == "function")
            try {
              n.componentDidMount();
            } catch (se) {
              yt(s, s.return, se);
            }
          if (s = i, n = s.updateQueue, n !== null) {
            var k = s.stateNode;
            try {
              var K = n.shared.hiddenCallbacks;
              if (K !== null)
                for (n.shared.hiddenCallbacks = null, n = 0; n < K.length; n++)
                  Of(K[n], k);
            } catch (se) {
              yt(s, s.return, se);
            }
          }
          m && o & 64 && Vm(i), el(i, i.return);
          break;
        case 27:
          (a & 2) !== 0 && Zm(i);
        case 5:
          i.tag !== 5 && i.tag !== 27 || Xm(i), Xa(
            n,
            i,
            a
          ), m && s === null && o & 4 && Br(i), el(i, i.return);
          break;
        case 6:
          Xm(i);
          break;
        case 26:
          k = i.stateNode, i.memoizedState !== null || k === null || Zt || Ru(
            di(k.ownerDocument),
            i.type,
            k
          ), Xa(
            n,
            i,
            a
          ), m && s === null && o & 4 && Br(i), el(i, i.return);
          break;
        case 12:
          Xa(
            n,
            i,
            a
          );
          break;
        case 31:
          Xa(
            n,
            i,
            a
          ), m && o & 4 && ch(n, i);
          break;
        case 13:
          Xa(
            n,
            i,
            a
          ), m && o & 4 && oh(n, i);
          break;
        case 22:
          i.memoizedState === null && Xa(
            n,
            i,
            a
          ), el(i, i.return);
          break;
        case 30:
          Xa(
            n,
            i,
            a
          ), el(i, i.return);
          break;
        case 7:
          el(i, i.return);
        default:
          Xa(
            n,
            i,
            a
          );
      }
      t = t.sibling;
    }
  }
  function Fr(e, t) {
    var a = null;
    e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (a = e.memoizedState.cachePool.pool), e = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (e = t.memoizedState.cachePool.pool), e !== a && (e != null && e.refCount++, a != null && $n(a));
  }
  function Pr(e, t) {
    e = null, t.alternate !== null && (e = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== e && (t.refCount++, e != null && $n(e));
  }
  function Ha(e, t, a, s) {
    var n = (a & 335544064) === a;
    if (t.subtreeFlags & (n ? 10262 : 10256))
      for (t = t.child; t !== null; )
        fh(
          e,
          t,
          a,
          s
        ), t = t.sibling;
    else n && eh(t);
  }
  function fh(e, t, a, s) {
    var n = (a & 335544064) === a;
    n && t.alternate === null && t.return !== null && t.return.alternate !== null && Mc(t);
    var i = t.flags;
    switch (t.tag) {
      case 0:
      case 11:
      case 15:
        Ha(
          e,
          t,
          a,
          s
        ), i & 2048 && ei(9, t);
        break;
      case 1:
        Ha(
          e,
          t,
          a,
          s
        );
        break;
      case 3:
        Ha(
          e,
          t,
          a,
          s
        ), n && Zr && (e = e.containerInfo, e = e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, e.style.viewTransitionName === "root" && (e.style.viewTransitionName = ""), e = e.ownerDocument.documentElement, e !== null && e.style.viewTransitionName === "none" && (e.style.viewTransitionName = "")), i & 2048 && (i = null, t.alternate !== null && (i = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== i && (t.refCount++, i != null && $n(i)));
        break;
      case 12:
        if (i & 2048) {
          Ha(
            e,
            t,
            a,
            s
          ), i = t.stateNode;
          try {
            var o = t.memoizedProps, m = o.id, k = o.onPostCommit;
            typeof k == "function" && k(
              m,
              t.alternate === null ? "mount" : "update",
              i.passiveEffectDuration,
              -0
            );
          } catch (K) {
            yt(t, t.return, K);
          }
        } else
          Ha(
            e,
            t,
            a,
            s
          );
        break;
      case 31:
        Ha(
          e,
          t,
          a,
          s
        );
        break;
      case 13:
        Ha(
          e,
          t,
          a,
          s
        );
        break;
      case 23:
        break;
      case 22:
        o = t.stateNode, m = t.alternate, t.memoizedState !== null ? (n && m !== null && m.memoizedState === null && Mc(m), o._visibility & 2 ? Ha(
          e,
          t,
          a,
          s
        ) : li(
          e,
          t
        )) : (n && m !== null && m.memoizedState !== null && Mc(t), o._visibility & 2 ? Ha(
          e,
          t,
          a,
          s
        ) : (o._visibility |= 2, en(
          e,
          t,
          a,
          s,
          (t.subtreeFlags & 10256) !== 0 || !1
        ))), i & 2048 && Fr(m, t);
        break;
      case 24:
        Ha(
          e,
          t,
          a,
          s
        ), i & 2048 && Pr(t.alternate, t);
        break;
      case 30:
        n && (i = t.alternate, i !== null && (al(i.child, !0), al(t.child, !0))), Ha(
          e,
          t,
          a,
          s
        );
        break;
      default:
        Ha(
          e,
          t,
          a,
          s
        );
    }
  }
  function en(e, t, a, s, n) {
    for (n = n && ((t.subtreeFlags & 10256) !== 0 || !1), t = t.child; t !== null; ) {
      var i = e, o = t, m = a, k = s, K = o.flags;
      switch (o.tag) {
        case 0:
        case 11:
        case 15:
          en(
            i,
            o,
            m,
            k,
            n
          ), ei(8, o);
          break;
        case 23:
          break;
        case 22:
          var se = o.stateNode;
          o.memoizedState !== null ? se._visibility & 2 ? en(
            i,
            o,
            m,
            k,
            n
          ) : li(
            i,
            o
          ) : (se._visibility |= 2, en(
            i,
            o,
            m,
            k,
            n
          )), n && K & 2048 && Fr(
            o.alternate,
            o
          );
          break;
        case 24:
          en(
            i,
            o,
            m,
            k,
            n
          ), n && K & 2048 && Pr(o.alternate, o);
          break;
        default:
          en(
            i,
            o,
            m,
            k,
            n
          );
      }
      t = t.sibling;
    }
  }
  function li(e, t) {
    if (t.subtreeFlags & 10256)
      for (t = t.child; t !== null; ) {
        var a = e, s = t, n = s.flags;
        switch (s.tag) {
          case 22:
            li(a, s), n & 2048 && Fr(
              s.alternate,
              s
            );
            break;
          case 24:
            li(a, s), n & 2048 && Pr(s.alternate, s);
            break;
          default:
            li(a, s);
        }
        t = t.sibling;
      }
  }
  var ws = 8192;
  function js(e, t, a) {
    if (e.subtreeFlags & ws)
      for (e = e.child; e !== null; )
        mh(
          e,
          t,
          a
        ), e = e.sibling;
  }
  function mh(e, t, a) {
    switch (e.tag) {
      case 26:
        js(
          e,
          t,
          a
        ), e.flags & ws && (e.memoizedState !== null ? Tx(
          a,
          Ia,
          e.memoizedState,
          e.memoizedProps
        ) : (e = e.stateNode, (t & 335544128) === t && wp(a, e)));
        break;
      case 5:
        js(
          e,
          t,
          a
        ), e.flags & ws && (e = e.stateNode, (t & 335544128) === t && wp(a, e));
        break;
      case 3:
      case 4:
        var s = Ia;
        Ia = di(e.stateNode.containerInfo), js(
          e,
          t,
          a
        ), Ia = s;
        break;
      case 22:
        e.memoizedState === null && (s = e.alternate, s !== null && s.memoizedState !== null ? (s = ws, ws = 16777216, js(
          e,
          t,
          a
        ), ws = s) : js(
          e,
          t,
          a
        ));
        break;
      case 30:
        if ((e.flags & ws) !== 0 && (s = e.memoizedProps.name, s != null && s !== "auto")) {
          var n = e.stateNode;
          n.paired = null, ka === null && (ka = /* @__PURE__ */ new Map()), ka.set(s, n);
        }
        js(
          e,
          t,
          a
        );
        break;
      default:
        js(
          e,
          t,
          a
        );
    }
  }
  function hh(e) {
    var t = e.alternate;
    if (t !== null && (e = t.child, e !== null)) {
      t.child = null;
      do
        t = e.sibling, e.sibling = null, e = t;
      while (e !== null);
    }
  }
  function si(e) {
    var t = e.deletions;
    if ((e.flags & 16) !== 0) {
      if (t !== null)
        for (var a = 0; a < t.length; a++) {
          var s = t[a];
          Wt = s, yh(
            s,
            e
          );
        }
      hh(e);
    }
    if (e.subtreeFlags & 10256)
      for (e = e.child; e !== null; )
        ph(e), e = e.sibling;
  }
  function ph(e) {
    switch (e.tag) {
      case 0:
      case 11:
      case 15:
        si(e), e.flags & 2048 && Hl(9, e, e.return);
        break;
      case 3:
        si(e);
        break;
      case 12:
        si(e);
        break;
      case 22:
        var t = e.stateNode;
        e.memoizedState !== null && t._visibility & 2 && (e.return === null || e.return.tag !== 13) ? (t._visibility &= -3, Dc(e)) : si(e);
        break;
      default:
        si(e);
    }
  }
  function Dc(e) {
    var t = e.deletions;
    if ((e.flags & 16) !== 0) {
      if (t !== null)
        for (var a = 0; a < t.length; a++) {
          var s = t[a];
          Wt = s, yh(
            s,
            e
          );
        }
      hh(e);
    }
    for (e = e.child; e !== null; ) {
      switch (t = e, t.tag) {
        case 0:
        case 11:
        case 15:
          Hl(8, t, t.return), Dc(t);
          break;
        case 22:
          a = t.stateNode, a._visibility & 2 && (a._visibility &= -3, Dc(t));
          break;
        default:
          Dc(t);
      }
      e = e.sibling;
    }
  }
  function yh(e, t) {
    for (; Wt !== null; ) {
      var a = Wt;
      switch (a.tag) {
        case 0:
        case 11:
        case 15:
          Hl(8, a, t);
          break;
        case 23:
        case 22:
          if (a.memoizedState !== null && a.memoizedState.cachePool !== null) {
            var s = a.memoizedState.cachePool.pool;
            s != null && s.refCount++;
          }
          break;
        case 24:
          $n(a.memoizedState.cache);
      }
      if (s = a.child, s !== null) s.return = a, Wt = s;
      else
        e: for (a = e; Wt !== null; ) {
          s = Wt;
          var n = s.sibling, i = s.return;
          if (nh(s), s === a) {
            Wt = null;
            break e;
          }
          if (n !== null) {
            n.return = i, Wt = n;
            break e;
          }
          Wt = i;
        }
    }
  }
  var Sv = {
    getCacheForType: function(e) {
      var t = Ft(Bt), a = t.data.get(e);
      return a === void 0 && (a = e(), t.data.set(e, a)), a;
    },
    cacheSignal: function() {
      return Ft(Bt).controller.signal;
    }
  }, Cv = typeof WeakMap == "function" ? WeakMap : Map, ft = 0, jt = null, st = null, ct = 0, pt = 0, za = null, Yl = !1, tn = !1, eu = !1, bl = 0, Ot = 0, Gl = 0, bs = 0, Rc = 0, _a = 0, an = 0, ni = null, va = null, tu = !1, Uc = 0, gh = 0, qc = 1 / 0, Lc = null, Ql = null, Mt = 0, Ka = null, Ns = null, il = 0, au = 0, lu = null, vh = null, ln = null, sn = null, nn = null, ii = 0, Bc = null;
  function Ta() {
    return (ft & 2) !== 0 && ct !== 0 ? ct & -ct : oe.T !== null ? mu() : as();
  }
  function xh() {
    if (_a === 0)
      if ((ct & 536870912) === 0 || et) {
        var e = Nt;
        Nt <<= 1, (Nt & 3932160) === 0 && (Nt = 262144), _a = e;
      } else _a = 536870912;
    return e = Pt.current, e !== null && (e.flags |= 32), _a;
  }
  function cn(e, t) {
    if (t != null) {
      var a = e.stateNode, s = a.ref;
      s === null && (s = a.ref = Ph(
        fl(e.memoizedProps, a)
      )), sn === null && (sn = []), sn.push(t.bind(null, s));
    }
  }
  function xa(e, t, a) {
    (e === jt && (pt === 2 || pt === 9) || e.cancelPendingCommit !== null) && (on(e, 0), Vl(
      e,
      ct,
      _a,
      !1
    )), ts(e, a), ((ft & 2) === 0 || e !== jt) && (e === jt && ((ft & 2) === 0 && (bs |= a), Ot === 4 && Vl(
      e,
      ct,
      _a,
      !1
    )), cl(e));
  }
  function wh(e, t, a) {
    if ((ft & 6) !== 0) throw Error(u(327));
    var s = !a && (t & 127) === 0 && (t & e.expiredLanes) === 0 || kl(e, t), n = s ? _v(e, t) : nu(e, t, !0), i = s;
    do {
      if (n === 0) {
        tn && !s && Vl(e, t, 0, !1);
        break;
      } else {
        if (a = e.current.alternate, i && !kv(a)) {
          n = nu(e, t, !1), i = !1;
          continue;
        }
        if (n === 2) {
          if (i = t, e.errorRecoveryDisabledLanes & i)
            var o = 0;
          else
            o = e.pendingLanes & -536870913, o = o !== 0 ? o : o & 536870912 ? 536870912 : 0;
          if (o !== 0) {
            t = o;
            e: {
              var m = e;
              n = ni;
              var k = m.current.memoizedState.isDehydrated;
              if (k && (on(m, o).flags |= 256), o = nu(
                m,
                o,
                !1
              ), o !== 2 && o !== 6) {
                if (eu && !k) {
                  m.errorRecoveryDisabledLanes |= i, bs |= i, n = 4;
                  break e;
                }
                i = va, va = n, i !== null && (va === null ? va = i : va.push.apply(
                  va,
                  i
                ));
              }
              n = o;
            }
            if (i = !1, n !== 2) continue;
          }
        }
        if (n === 1) {
          on(e, 0), Vl(e, t, 0, !0);
          break;
        }
        e: {
          switch (s = e, i = n, i) {
            case 0:
            case 1:
              throw Error(u(345));
            case 4:
              if ((t & 4194048) !== t && (t & 62914560) !== t)
                break;
            case 6:
              Vl(
                s,
                t,
                _a,
                !Yl
              );
              break e;
            case 2:
              va = null;
              break;
            case 3:
            case 5:
              break;
            default:
              throw Error(u(329));
          }
          if ((t & 62914560) === t && (n = Uc + 300 - lt(), 10 < n)) {
            if (Vl(
              s,
              t,
              _a,
              !Yl
            ), It(s, 0, !0) !== 0) break e;
            il = t, s.timeoutHandle = Su(
              jh.bind(
                null,
                s,
                a,
                va,
                Lc,
                tu,
                t,
                _a,
                bs,
                an,
                Yl,
                i,
                "Throttled",
                -0,
                0
              ),
              n
            );
            break e;
          }
          jh(
            s,
            a,
            va,
            Lc,
            tu,
            t,
            _a,
            bs,
            an,
            Yl,
            i,
            null,
            -0,
            0
          );
        }
      }
      break;
    } while (!0);
    cl(e);
  }
  function jh(e, t, a, s, n, i, o, m, k, K, se, ye, V, te) {
    e.timeoutHandle = -1;
    var Te = t.subtreeFlags, He = (i & 335544064) === i;
    if (ye = null, (He || Te & 8192 || (Te & 16785408) === 16785408) && (ye = {
      stylesheets: null,
      count: 0,
      imgCount: 0,
      imgBytes: 0,
      suspenseyImages: [],
      waitingForImages: !0,
      waitingForViewTransition: !1,
      unsuspend: Ja
    }, ka = null, mh(
      t,
      i,
      ye
    ), He && (Te = ye, He = e.containerInfo, He = (He.nodeType === 9 ? He : He.ownerDocument).__reactViewTransition, He != null && (Te.count++, Te.waitingForViewTransition = !0, Te = hi.bind(Te), He.finished.then(Te, Te))), Te = (i & 62914560) === i ? Uc - lt() : (i & 4194048) === i ? gh - lt() : 0, Te = Mx(
      ye,
      Te
    ), Te !== null)) {
      il = i, e.cancelPendingCommit = Te(
        Th.bind(
          null,
          e,
          t,
          i,
          a,
          s,
          n,
          o,
          m,
          k,
          K,
          se,
          ye,
          null,
          V,
          te
        )
      ), Vl(e, i, o, !K);
      return;
    }
    Th(
      e,
      t,
      i,
      a,
      s,
      n,
      o,
      m,
      k,
      K,
      se,
      ye
    );
  }
  function kv(e) {
    for (var t = e; ; ) {
      var a = t.tag;
      if ((a === 0 || a === 11 || a === 15) && t.flags & 16384 && (a = t.updateQueue, a !== null && (a = a.stores, a !== null)))
        for (var s = 0; s < a.length; s++) {
          var n = a[s], i = n.getSnapshot;
          n = n.value;
          try {
            if (!Sa(i(), n)) return !1;
          } catch {
            return !1;
          }
        }
      if (a = t.child, t.subtreeFlags & 16384 && a !== null)
        a.return = t, t = a;
      else {
        if (t === e) break;
        for (; t.sibling === null; ) {
          if (t.return === null || t.return === e) return !0;
          t = t.return;
        }
        t.sibling.return = t.return, t = t.sibling;
      }
    }
    return !0;
  }
  function Vl(e, t, a, s) {
    t = Oi(e, t), t &= ~Rc, t &= ~bs, e.suspendedLanes |= t, e.pingedLanes &= ~t, s && (e.warmLanes |= t), s = e.expirationTimes;
    for (var n = t; 0 < n; ) {
      var i = 31 - de(n), o = 1 << i;
      s[i] = -1, n &= ~o;
    }
    a !== 0 && C(e, a, t);
  }
  function Hc() {
    return (ft & 6) === 0 ? (ci(0), !1) : !0;
  }
  function su() {
    if (st !== null) {
      if (pt === 0)
        var e = st.return;
      else
        e = st, yl = us = null, fr(e), Xs = null, Qn = 0, e = st;
      for (; e !== null; )
        Qm(e.alternate, e), e = e.return;
      st = null;
    }
  }
  function on(e, t) {
    var a = e.timeoutHandle;
    return a !== -1 && (e.timeoutHandle = -1, Wv(a)), a = e.cancelPendingCommit, a !== null && (e.cancelPendingCommit = null, a()), il = 0, su(), jt = e, st = a = hl(e.current, null), ct = t, pt = 0, za = null, Yl = !1, tn = kl(e, t), eu = !1, an = _a = Rc = bs = Gl = Ot = 0, va = ni = null, tu = !1, bl = Oi(e, t), Ki(), a;
  }
  function bh(e, t) {
    Je = null, oe.H = xc, t === Is || t === nc ? (t = Tf(), pt = 3) : t === Po ? (t = Tf(), pt = 4) : pt = t === zr ? 8 : t !== null && typeof t == "object" && typeof t.then == "function" ? 6 : 1, za = t, st === null && (Ot = 1, wc(
      e,
      Ua(t, e.current)
    ));
  }
  function Nh() {
    var e = Pt.current;
    return e === null ? !0 : (ct & 4194048) === ct ? na === null : (ct & 62914560) === ct || (ct & 536870912) !== 0 ? e === na : !1;
  }
  function Sh() {
    var e = oe.H;
    return oe.H = xc, e === null ? xc : e;
  }
  function Ch() {
    var e = oe.A;
    return oe.A = Sv, e;
  }
  function $c() {
    Ot = 4, Yl || (ct & 4194048) !== ct && Pt.current !== null || (tn = !0), (Gl & 134217727) === 0 && (bs & 134217727) === 0 || jt === null || Vl(
      jt,
      ct,
      _a,
      !1
    );
  }
  function nu(e, t, a) {
    var s = ft;
    ft |= 2;
    var n = Sh(), i = Ch();
    (jt !== e || ct !== t) && (Lc = null, on(e, t)), t = !1;
    var o = Ot;
    e: do
      try {
        if (pt !== 0 && st !== null) {
          var m = st, k = za;
          switch (pt) {
            case 8:
              su(), o = 6;
              break e;
            case 3:
            case 2:
            case 9:
            case 6:
              Pt.current === null && (t = !0);
              var K = pt;
              if (pt = 0, za = null, rn(e, m, k, K), a && tn) {
                o = 0;
                break e;
              }
              break;
            default:
              K = pt, pt = 0, za = null, rn(e, m, k, K);
          }
        }
        zv(), o = Ot;
        break;
      } catch (se) {
        bh(e, se);
      }
    while (!0);
    return t && e.shellSuspendCounter++, yl = us = null, ft = s, oe.H = n, oe.A = i, st === null && (jt = null, ct = 0, Ki()), o;
  }
  function zv() {
    for (; st !== null; ) kh(st);
  }
  function _v(e, t) {
    var a = ft;
    ft |= 2;
    var s = Sh(), n = Ch();
    jt !== e || ct !== t ? (Lc = null, qc = lt() + 500, on(e, t)) : tn = kl(
      e,
      t
    );
    e: do
      try {
        if (pt !== 0 && st !== null) {
          t = st;
          var i = za;
          t: switch (pt) {
            case 1:
              pt = 0, za = null, rn(e, t, i, 1);
              break;
            case 2:
            case 9:
              if (zf(i)) {
                pt = 0, za = null, zh(t);
                break;
              }
              t = function() {
                pt !== 2 && pt !== 9 || jt !== e || (pt = 7), cl(e);
              }, i.then(t, t);
              break e;
            case 3:
              pt = 7;
              break e;
            case 4:
              pt = 5;
              break e;
            case 7:
              zf(i) ? (pt = 0, za = null, zh(t)) : (pt = 0, za = null, rn(e, t, i, 7));
              break;
            case 5:
              var o = null;
              switch (st.tag) {
                case 26:
                  o = st.memoizedState;
                case 5:
                case 27:
                  var m = st;
                  if (o ? vp(o) : m.stateNode.complete) {
                    pt = 0, za = null;
                    var k = m.sibling;
                    if (k !== null) st = k;
                    else {
                      var K = m.return;
                      K !== null ? (st = K, Yc(K)) : st = null;
                    }
                    break t;
                  }
              }
              pt = 0, za = null, rn(e, t, i, 5);
              break;
            case 6:
              pt = 0, za = null, rn(e, t, i, 6);
              break;
            case 8:
              su(), Ot = 6;
              break e;
            default:
              throw Error(u(462));
          }
        }
        Tv();
        break;
      } catch (se) {
        bh(e, se);
      }
    while (!0);
    return yl = us = null, oe.H = s, oe.A = n, ft = a, st !== null ? 0 : (jt = null, ct = 0, Ki(), Ot);
  }
  function Tv() {
    for (; st !== null && !Qt(); )
      kh(st);
  }
  function kh(e) {
    var t = Ym(e.alternate, e, bl);
    e.memoizedProps = e.pendingProps, t === null ? Yc(e) : st = t;
  }
  function zh(e) {
    var t = e, a = t.alternate;
    switch (t.tag) {
      case 15:
      case 0:
        t = Rm(
          a,
          t,
          t.pendingProps,
          t.type,
          void 0,
          ct
        );
        break;
      case 11:
        t = Rm(
          a,
          t,
          t.pendingProps,
          t.type.render,
          t.ref,
          ct
        );
        break;
      case 5:
        fr(t);
        var s = t;
        s === Kt && (et ? (ec(s), s.tag === 5 && s.stateNode != null && (St = s.stateNode)) : (ec(s), et = !0));
      default:
        Qm(a, t), t = st = yf(t, bl), t = Ym(a, t, bl);
    }
    e.memoizedProps = e.pendingProps, t === null ? Yc(e) : st = t;
  }
  function rn(e, t, a, s) {
    yl = us = null, fr(t), Xs = null, Qn = 0;
    var n = t.return;
    try {
      if (yv(
        e,
        n,
        t,
        a,
        ct
      )) {
        Ot = 1, wc(
          e,
          Ua(a, e.current)
        ), st = null;
        return;
      }
    } catch (i) {
      if (n !== null) throw st = n, i;
      Ot = 1, wc(
        e,
        Ua(a, e.current)
      ), st = null;
      return;
    }
    t.flags & 32768 ? (et || s === 1 ? e = !0 : tn || (ct & 536870912) !== 0 ? e = !1 : (Yl = e = !0, (s === 2 || s === 9 || s === 3 || s === 6) && (s = Pt.current, s !== null && s.tag === 13 && (s.flags |= 16384))), _h(t, e)) : Yc(t);
  }
  function Yc(e) {
    var t = e;
    do {
      if ((t.flags & 32768) !== 0) {
        _h(
          t,
          Yl
        );
        return;
      }
      e = t.return;
      var a = wv(
        t.alternate,
        t,
        bl
      );
      if (a !== null) {
        st = a;
        return;
      }
      if (t = t.sibling, t !== null) {
        st = t;
        return;
      }
      st = t = e;
    } while (t !== null);
    Ot === 0 && (Ot = 5);
  }
  function _h(e, t) {
    do {
      var a = jv(e.alternate, e);
      if (a !== null) {
        a.flags &= 32767, st = a;
        return;
      }
      if (a = e.return, a !== null && (a.flags |= 32768, a.subtreeFlags = 0, a.deletions = null), !t && (e = e.sibling, e !== null)) {
        st = e;
        return;
      }
      st = e = a;
    } while (e !== null);
    Ot = 6, st = null;
  }
  function Th(e, t, a, s, n, i, o, m, k, K, se, ye) {
    e.cancelPendingCommit = null;
    do
      Gc();
    while (Mt !== 0);
    if ((ft & 6) !== 0) throw Error(u(327));
    if (t !== null) {
      if (t === e.current) throw Error(u(177));
      e === jt && (st = jt = null, ct = 0), Ns = t, Ka = e, il = a, lu = n, vh = s, Mv(
        e,
        t,
        a,
        o,
        m,
        k,
        ye
      );
    }
  }
  function Mv(e, t, a, s, n, i, o) {
    var m = t.lanes | t.childLanes;
    if (au = m, m |= Ho, go(
      e,
      a,
      m,
      s,
      n,
      i
    ), sn = null, (a & 335544064) === a ? (nn = sv(e), s = 10262) : (nn = null, s = 10256), (t.subtreeFlags & s) !== 0 || (t.flags & s) !== 0 ? (e.callbackNode = null, e.callbackPriority = 0, Uv(ca, function() {
      return ru(), null;
    })) : (e.callbackNode = null, e.callbackPriority = 0), _c = !1, s = (t.flags & 13878) !== 0, (t.subtreeFlags & 13878) !== 0 || s) {
      s = oe.T, oe.T = null, n = we.p, we.p = 2, i = ft, ft |= 4;
      try {
        bv(e, t, a);
      } finally {
        ft = i, we.p = n, oe.T = s;
      }
    }
    Mt = 1, _c ? ln = ax(
      o,
      e.containerInfo,
      nn,
      iu,
      cu,
      Av,
      ou,
      ru,
      Ev
    ) : (iu(), cu(), ou());
  }
  function Ev(e) {
    if (Mt !== 0) {
      var t = Ka.onRecoverableError;
      t(e, { componentStack: null });
    }
  }
  function Av() {
    Mt === 3 && (Mt = 0, dh(Ns, Ka), Mt = 4);
  }
  function iu() {
    if (Mt === 1) {
      Mt = 0;
      var e = Ka, t = Ns, a = il, s = (t.flags & 13878) !== 0;
      if ((t.subtreeFlags & 13878) !== 0 || s) {
        s = oe.T, oe.T = null;
        var n = we.p;
        we.p = 2;
        var i = ft;
        ft |= 4;
        try {
          ai = Ec = !1, rh(t, e, a), a = ju;
          var o = nf(e.containerInfo), m = a.focusedElem, k = a.selectionRange;
          if (o !== m && m && m.ownerDocument && sf(
            m.ownerDocument.documentElement,
            m
          )) {
            if (k !== null && Ro(m)) {
              var K = k.start, se = k.end;
              if (se === void 0 && (se = K), "selectionStart" in m)
                m.selectionStart = K, m.selectionEnd = Math.min(
                  se,
                  m.value.length
                );
              else {
                var ye = m.ownerDocument || document, V = ye && ye.defaultView || window;
                if (V.getSelection) {
                  var te = V.getSelection(), Te = m.textContent.length, He = Math.min(k.start, Te), Fe = k.end === void 0 ? He : Math.min(k.end, Te);
                  !te.extend && He > Fe && (o = Fe, Fe = He, He = o);
                  var X = lf(
                    m,
                    He
                  ), B = lf(
                    m,
                    Fe
                  );
                  if (X && B && (te.rangeCount !== 1 || te.anchorNode !== X.node || te.anchorOffset !== X.offset || te.focusNode !== B.node || te.focusOffset !== B.offset)) {
                    var F = ye.createRange();
                    F.setStart(X.node, X.offset), te.removeAllRanges(), He > Fe ? (te.addRange(F), te.extend(B.node, B.offset)) : (F.setEnd(B.node, B.offset), te.addRange(F));
                  }
                }
              }
            }
            for (ye = [], te = m; te = te.parentNode; )
              te.nodeType === 1 && ye.push({
                element: te,
                left: te.scrollLeft,
                top: te.scrollTop
              });
            for (typeof m.focus == "function" && m.focus(), m = 0; m < ye.length; m++) {
              var he = ye[m];
              he.element.scrollLeft = he.left, he.element.scrollTop = he.top;
            }
          }
          gn = !!wu, ju = wu = null;
        } finally {
          ft = i, we.p = n, oe.T = s;
        }
      }
      e.current = t, Mt = 2;
    }
  }
  function cu() {
    if (Mt === 2) {
      Mt = 0;
      var e = Ka, t = Ns, a = (t.flags & 8772) !== 0;
      if ((t.subtreeFlags & 8772) !== 0 || a) {
        a = oe.T, oe.T = null;
        var s = we.p;
        we.p = 2;
        var n = ft;
        ft |= 4;
        try {
          lh(e, t.alternate, t);
        } finally {
          ft = n, we.p = s, oe.T = a;
        }
      }
      Mt = 3;
    }
  }
  function ou() {
    if (Mt === 4 || Mt === 3) {
      Mt = 0;
      var e = ln;
      ln = null, sa();
      var t = Ka, a = Ns, s = il, n = vh, i = (s & 335544064) === s ? 10262 : 10256;
      if ((a.subtreeFlags & i) !== 0 || (a.flags & i) !== 0 ? Mt = 5 : (Mt = 0, Ns = Ka = null, Mh(t, t.pendingLanes)), i = t.pendingLanes, i === 0 && (Ql = null), ba(s), a = a.stateNode, re && typeof re.onCommitFiberRoot == "function")
        try {
          re.onCommitFiberRoot(
            T,
            a,
            void 0,
            (a.current.flags & 128) === 128
          );
        } catch {
        }
      if (n !== null) {
        a = oe.T, i = we.p, we.p = 2, oe.T = null;
        try {
          for (var o = t.onRecoverableError, m = 0; m < n.length; m++) {
            var k = n[m];
            o(k.value, {
              componentStack: k.stack
            });
          }
        } finally {
          oe.T = a, we.p = i;
        }
      }
      if (n = sn, o = nn, nn = null, n !== null && (sn = null, o === null && (o = []), e !== null))
        for (k = 0; k < n.length; k++)
          a = (0, n[k])(
            o
          ), a !== void 0 && e.finished.finally(a);
      (il & 3) !== 0 && Gc(), cl(t), i = t.pendingLanes, (s & 261930) !== 0 && (i & 42) !== 0 ? t === Bc ? ii++ : (ii = 0, Bc = t) : (ii = 0, Bc = null), ci(0);
    }
  }
  function Mh(e, t) {
    (e.pooledCacheLanes &= t) === 0 && (t = e.pooledCache, t != null && (e.pooledCache = null, $n(t)));
  }
  function Gc() {
    return ln !== null && (ln.skipTransition(), ln = null), iu(), cu(), ou(), ru();
  }
  function ru() {
    if (Mt !== 5) return !1;
    var e = Ka, t = au;
    au = 0;
    var a = ba(il), s = oe.T, n = we.p;
    try {
      we.p = 32 > a ? 32 : a, oe.T = null, a = lu, lu = null;
      var i = Ka, o = il;
      if (Mt = 0, Ns = Ka = null, il = 0, (ft & 6) !== 0) throw Error(u(331));
      var m = ft;
      if (ft |= 4, ph(i.current), fh(
        i,
        i.current,
        o,
        a
      ), ft = m, ci(0, !1), re && typeof re.onPostCommitFiberRoot == "function")
        try {
          re.onPostCommitFiberRoot(T, i);
        } catch {
        }
      return !0;
    } finally {
      we.p = n, oe.T = s, Mh(e, t);
    }
  }
  function Eh(e, t, a) {
    t = Ua(a, t), t = kr(e.stateNode, t, 2), e = Ul(e, t, 2), e !== null && (ts(e, 2), cl(e));
  }
  function yt(e, t, a) {
    if (e.tag === 3)
      Eh(e, e, a);
    else
      for (; t !== null; ) {
        if (t.tag === 3) {
          Eh(
            t,
            e,
            a
          );
          break;
        } else if (t.tag === 1) {
          var s = t.stateNode;
          if (typeof t.type.getDerivedStateFromError == "function" || typeof s.componentDidCatch == "function" && (Ql === null || !Ql.has(s))) {
            e = Ua(a, e), a = zm(2), s = Ul(t, a, 2), s !== null && (_m(
              a,
              s,
              t,
              e
            ), ts(s, 2), cl(s));
            break;
          }
        }
        t = t.return;
      }
  }
  function uu(e, t, a) {
    var s = e.pingCache;
    if (s === null) {
      s = e.pingCache = new Cv();
      var n = /* @__PURE__ */ new Set();
      s.set(t, n);
    } else
      n = s.get(t), n === void 0 && (n = /* @__PURE__ */ new Set(), s.set(t, n));
    n.has(a) || (eu = !0, n.add(a), e = Ov.bind(null, e, t, a), t.then(e, e));
  }
  function Ov(e, t, a) {
    var s = e.pingCache;
    s !== null && s.delete(t), e.pingedLanes |= e.suspendedLanes & a, e.warmLanes &= ~a, jt === e && (ct & a) === a && ((Ot === 4 || Ot === 3 && (ct & 62914560) === ct && 300 > lt() - Uc) && (ft & 2) === 0 ? on(e, 0) : Rc |= a, an === ct && (an = 0)), cl(e);
  }
  function Ah(e, t) {
    t === 0 && (t = Ri()), e = cs(e, t), e !== null && (ts(e, t), cl(e));
  }
  function Dv(e) {
    var t = e.memoizedState, a = 0;
    t !== null && (a = t.retryLane), Ah(e, a);
  }
  function Rv(e, t) {
    var a = 0;
    switch (e.tag) {
      case 31:
      case 13:
        var s = e.stateNode, n = e.memoizedState;
        n !== null && (a = n.retryLane);
        break;
      case 19:
        s = e.stateNode;
        break;
      case 22:
        s = e.stateNode._retryCache;
        break;
      default:
        throw Error(u(314));
    }
    s !== null && s.delete(t), Ah(e, a);
  }
  function Uv(e, t) {
    return xt(e, t);
  }
  var un = null, dn = null, du = !1, Qc = !1, fu = !1, Il = 0;
  function cl(e) {
    e !== dn && e.next === null && (dn === null ? un = dn = e : dn = dn.next = e), Qc = !0, du || (du = !0, Lv());
  }
  function ci(e, t) {
    if (!fu && Qc) {
      fu = !0;
      do
        for (var a = !1, s = un; s !== null; ) {
          if (e !== 0) {
            var n = s.pendingLanes;
            if (n === 0) var i = 0;
            else {
              var o = s.suspendedLanes, m = s.pingedLanes;
              i = (1 << 31 - de(42 | e) + 1) - 1, i &= n & ~(o & ~m), i = i & 201326741 ? i & 201326741 | 1 : i ? i | 2 : 0;
            }
            i !== 0 && (a = !0, Uh(s, i));
          } else
            i = ct, i = It(
              s,
              s === jt ? i : 0,
              s.cancelPendingCommit !== null || s.timeoutHandle !== -1
            ), (i & 3) === 0 || kl(s, i) || (a = !0, Uh(s, i));
          s = s.next;
        }
      while (a);
      fu = !1;
    }
  }
  function qv() {
    Oh();
  }
  function Oh() {
    Qc = du = !1;
    var e = 0;
    Il !== 0 && Zv() && (e = Il);
    for (var t = lt(), a = null, s = un; s !== null; ) {
      var n = s.next, i = Dh(s, t);
      i === 0 ? (s.next = null, a === null ? un = n : a.next = n, n === null && (dn = a)) : (a = s, (e !== 0 || (i & 3) !== 0) && (Qc = !0)), s = n;
    }
    Mt !== 0 && Mt !== 5 || ci(e), Il !== 0 && (Il = 0);
  }
  function Dh(e, t) {
    for (var a = e.suspendedLanes, s = e.pingedLanes, n = e.expirationTimes, i = e.pendingLanes & -62914561; 0 < i; ) {
      var o = 31 - de(i), m = 1 << o, k = n[o];
      k === -1 ? ((m & a) === 0 || (m & s) !== 0) && (n[o] = Di(m, t)) : k <= t && (e.expiredLanes |= m), i &= ~m;
    }
    if (t = jt, a = ct, a = It(
      e,
      e === t ? a : 0,
      e.cancelPendingCommit !== null || e.timeoutHandle !== -1
    ), s = e.callbackNode, a === 0 || e === t && (pt === 2 || pt === 9) || e.cancelPendingCommit !== null)
      return s !== null && s !== null && Dt(s), e.callbackNode = null, e.callbackPriority = 0;
    if ((a & 3) === 0 || kl(e, a)) {
      if (t = a & -a, t === e.callbackPriority) return t;
      switch (s !== null && Dt(s), ba(a)) {
        case 2:
        case 8:
          a = Et;
          break;
        case 32:
          a = ca;
          break;
        case 268435456:
          a = E;
          break;
        default:
          a = ca;
      }
      return s = Rh.bind(null, e), a = xt(a, s), e.callbackPriority = t, e.callbackNode = a, t;
    }
    return s !== null && s !== null && Dt(s), e.callbackPriority = 2, e.callbackNode = null, 2;
  }
  function Rh(e, t) {
    if (Mt !== 0 && Mt !== 5)
      return e.callbackNode = null, e.callbackPriority = 0, null;
    var a = e.callbackNode;
    if (Gc() && e.callbackNode !== a)
      return null;
    var s = ct;
    return s = It(
      e,
      e === jt ? s : 0,
      e.cancelPendingCommit !== null || e.timeoutHandle !== -1
    ), s === 0 ? null : (wh(e, s, t), Dh(e, lt()), e.callbackNode != null && e.callbackNode === a ? Rh.bind(null, e) : null);
  }
  function Uh(e, t) {
    if (Gc()) return null;
    wh(e, t, !0);
  }
  function Lv() {
    Jv(function() {
      (ft & 6) !== 0 ? xt(
        ia,
        qv
      ) : Oh();
    });
  }
  function mu() {
    if (Il === 0) {
      var e = ms;
      e === 0 && (e = Ve, Ve <<= 1, (Ve & 261888) === 0 && (Ve = 256)), Il = e;
    }
    return Il;
  }
  function qh(e) {
    return e == null || typeof e == "symbol" || typeof e == "boolean" ? null : typeof e == "function" ? e : Hi(e);
  }
  function Bv(e, t, a, s, n) {
    if (t === "submit" && a && a.stateNode === n) {
      var i = qh(
        (n[ha] || null).action
      ), o = s.submitter;
      o && (t = (t = o[ha] || null) ? qh(t.formAction) : o.getAttribute("formAction"), t !== null && (i = t, o = null));
      var m = new Qi(
        "action",
        "action",
        null,
        s,
        n
      );
      e.push({
        event: m,
        listeners: [
          {
            instance: null,
            listener: function() {
              if (s.defaultPrevented) {
                if (Il !== 0) {
                  var k = new FormData(n, o);
                  jr(
                    a,
                    {
                      pending: !0,
                      data: k,
                      method: n.method,
                      action: i
                    },
                    null,
                    k
                  );
                }
              } else
                typeof i == "function" && (m.preventDefault(), k = new FormData(n, o), jr(
                  a,
                  {
                    pending: !0,
                    data: k,
                    method: n.method,
                    action: i
                  },
                  i,
                  k
                ));
            },
            currentTarget: n
          }
        ]
      });
    }
  }
  for (var hu = 0; hu < Bo.length; hu++) {
    var pu = Bo[hu], Hv = pu.toLowerCase(), $v = pu[0].toUpperCase() + pu.slice(1);
    Qa(
      Hv,
      "on" + $v
    );
  }
  Qa(rf, "onAnimationEnd"), Qa(uf, "onAnimationIteration"), Qa(df, "onAnimationStart"), Qa("dblclick", "onDoubleClick"), Qa("focusin", "onFocus"), Qa("focusout", "onBlur"), Qa(Wg, "onTransitionRun"), Qa(Jg, "onTransitionStart"), Qa(Fg, "onTransitionCancel"), Qa(ff, "onTransitionEnd"), As("onMouseEnter", ["mouseout", "mouseover"]), As("onMouseLeave", ["mouseout", "mouseover"]), As("onPointerEnter", ["pointerout", "pointerover"]), As("onPointerLeave", ["pointerout", "pointerover"]), ss(
    "onChange",
    "change click focusin focusout input keydown keyup selectionchange".split(" ")
  ), ss(
    "onSelect",
    "focusout contextmenu dragend focusin keydown keyup mousedown mouseup selectionchange".split(
      " "
    )
  ), ss("onBeforeInput", [
    "compositionend",
    "keypress",
    "textInput",
    "paste"
  ]), ss(
    "onCompositionEnd",
    "compositionend focusout keydown keypress keyup mousedown".split(" ")
  ), ss(
    "onCompositionStart",
    "compositionstart focusout keydown keypress keyup mousedown".split(" ")
  ), ss(
    "onCompositionUpdate",
    "compositionupdate focusout keydown keypress keyup mousedown".split(" ")
  );
  var oi = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange resize seeked seeking stalled suspend timeupdate volumechange waiting".split(
    " "
  ), Yv = new Set(
    "beforetoggle cancel close invalid load scroll scrollend toggle".split(" ").concat(oi)
  );
  function Lh(e, t) {
    t = (t & 4) !== 0;
    for (var a = 0; a < e.length; a++) {
      var s = e[a], n = s.event;
      s = s.listeners;
      e: {
        var i = void 0;
        if (t)
          for (var o = s.length - 1; 0 <= o; o--) {
            var m = s[o], k = m.instance, K = m.currentTarget;
            if (m = m.listener, k !== i && n.isPropagationStopped())
              break e;
            i = m, n.currentTarget = K;
            try {
              i(n);
            } catch (se) {
              Xi(se);
            }
            n.currentTarget = null, i = k;
          }
        else
          for (o = 0; o < s.length; o++) {
            if (m = s[o], k = m.instance, K = m.currentTarget, m = m.listener, k !== i && n.isPropagationStopped())
              break e;
            i = m, n.currentTarget = K;
            try {
              i(n);
            } catch (se) {
              Xi(se);
            }
            n.currentTarget = null, i = k;
          }
      }
    }
  }
  function nt(e, t) {
    var a = t[bd];
    a === void 0 && (a = t[bd] = /* @__PURE__ */ new Set());
    var s = e + "__bubble";
    a.has(s) || (Bh(t, e, 2, !1), a.add(s));
  }
  function yu(e, t, a) {
    var s = 0;
    t && (s |= 4), Bh(
      a,
      e,
      s,
      t
    );
  }
  var Vc = "_reactListening" + Math.random().toString(36).slice(2);
  function gu(e) {
    if (!e[Vc]) {
      e[Vc] = !0, Cd.forEach(function(a) {
        a !== "selectionchange" && (Yv.has(a) || yu(a, !1, e), yu(a, !0, e));
      });
      var t = e.nodeType === 9 ? e : e.ownerDocument;
      t === null || t[Vc] || (t[Vc] = !0, yu("selectionchange", !1, t));
    }
  }
  function Bh(e, t, a, s) {
    switch (_p(t)) {
      case 2:
        var n = Dx;
        break;
      case 8:
        n = Rx;
        break;
      default:
        n = qu;
    }
    a = n.bind(
      null,
      t,
      a,
      e
    ), n = void 0, !Co || t !== "touchstart" && t !== "touchmove" && t !== "wheel" || (n = !0), s ? n !== void 0 ? e.addEventListener(t, a, {
      capture: !0,
      passive: n
    }) : e.addEventListener(t, a, !0) : n !== void 0 ? e.addEventListener(t, a, {
      passive: n
    }) : e.addEventListener(t, a, !1);
  }
  function vu(e, t, a, s, n) {
    var i = s;
    if ((t & 1) === 0 && (t & 2) === 0 && s !== null)
      e: for (; ; ) {
        if (s === null) return;
        var o = s.tag;
        if (o === 3 || o === 4) {
          var m = s.stateNode.containerInfo;
          if (m === n) break;
          if (o === 4)
            for (o = s.return; o !== null; ) {
              var k = o.tag;
              if ((k === 3 || k === 4) && o.stateNode.containerInfo === n)
                return;
              o = o.return;
            }
          for (; m !== null; ) {
            if (o = ls(m), o === null) return;
            if (k = o.tag, k === 5 || k === 6 || k === 26 || k === 27) {
              s = i = o;
              continue e;
            }
            m = m.parentNode;
          }
        }
        s = s.return;
      }
    Ld(function() {
      var K = i, se = No(a), ye = [];
      e: {
        var V = mf.get(e);
        if (V !== void 0) {
          var te = Qi, Te = e;
          switch (e) {
            case "keypress":
              if (Yi(a) === 0) break e;
            case "keydown":
            case "keyup":
              te = kg;
              break;
            case "focusin":
              Te = "focus", te = To;
              break;
            case "focusout":
              Te = "blur", te = To;
              break;
            case "beforeblur":
            case "afterblur":
              te = To;
              break;
            case "click":
              if (a.button === 2) break e;
            case "auxclick":
            case "dblclick":
            case "mousedown":
            case "mousemove":
            case "mouseup":
            case "mouseout":
            case "mouseover":
            case "contextmenu":
              te = $d;
              break;
            case "drag":
            case "dragend":
            case "dragenter":
            case "dragexit":
            case "dragleave":
            case "dragover":
            case "dragstart":
            case "drop":
              te = hg;
              break;
            case "touchcancel":
            case "touchend":
            case "touchmove":
            case "touchstart":
              te = Eg;
              break;
            case rf:
            case uf:
            case df:
              te = gg;
              break;
            case ff:
              te = Og;
              break;
            case "scroll":
            case "scrollend":
              te = fg;
              break;
            case "wheel":
              te = Rg;
              break;
            case "copy":
            case "cut":
            case "paste":
              te = xg;
              break;
            case "gotpointercapture":
            case "lostpointercapture":
            case "pointercancel":
            case "pointerdown":
            case "pointermove":
            case "pointerout":
            case "pointerover":
            case "pointerup":
              te = Gd;
              break;
            case "submit":
              te = Tg;
              break;
            case "toggle":
            case "beforetoggle":
              te = qg;
          }
          var He = (t & 4) !== 0, Fe = !He && (e === "scroll" || e === "scrollend"), X = He ? V !== null ? V + "Capture" : null : V;
          He = [];
          for (var B = K, F; B !== null; ) {
            var he = B;
            if (F = he.stateNode, he = he.tag, he !== 5 && he !== 26 && he !== 27 || F === null || X === null || (he = Mn(B, X), he != null && He.push(
              ri(B, he, F)
            )), Fe) break;
            B = B.return;
          }
          0 < He.length && (V = new te(
            V,
            Te,
            null,
            a,
            se
          ), ye.push({ event: V, listeners: He }));
        }
      }
      if ((t & 7) === 0) {
        e: {
          if (te = e === "mouseover" || e === "pointerover", V = e === "mouseout" || e === "pointerout", te && a !== bo && (Te = a.relatedTarget || a.fromElement) && (ls(Te) || Te[Ts]))
            break e;
          (V || te) && (Te = se.window === se ? se : (te = se.ownerDocument) ? te.defaultView || te.parentWindow : window, V ? (te = a.relatedTarget || a.toElement, V = K, te = te ? ls(te) : null, te !== null && (Fe = y(te), He = te.tag, te !== Fe || He !== 5 && He !== 27 && He !== 6) && (te = null)) : (V = null, te = K), V !== te && (He = $d, he = "onMouseLeave", X = "onMouseEnter", B = "mouse", (e === "pointerout" || e === "pointerover") && (He = Gd, he = "onPointerLeave", X = "onPointerEnter", B = "pointer"), Fe = V == null ? Te : Tn(V), F = te == null ? Te : Tn(te), Te = new He(
            he,
            B + "leave",
            V,
            a,
            se
          ), Te.target = Fe, Te.relatedTarget = F, he = null, ls(se) === K && (He = new He(
            X,
            B + "enter",
            te,
            a,
            se
          ), He.target = F, He.relatedTarget = Fe, he = He), Fe = he, He = V && te ? ae(
            V,
            te,
            Gv
          ) : null, V !== null && Hh(
            ye,
            Te,
            V,
            He,
            !1
          ), te !== null && Fe !== null && Hh(
            ye,
            Fe,
            te,
            He,
            !0
          )));
        }
        e: {
          if (V = K ? Tn(K) : window, te = V.nodeName && V.nodeName.toLowerCase(), te === "select" || te === "input" && V.type === "file")
            var Ue = Jd;
          else if (Zd(V))
            if (Fd)
              Ue = Xg;
            else {
              Ue = Vg;
              var ot = Qg;
            }
          else
            te = V.nodeName, !te || te.toLowerCase() !== "input" || V.type !== "checkbox" && V.type !== "radio" ? K && jo(K.elementType) && (Ue = Jd) : Ue = Ig;
          if (Ue && (Ue = Ue(e, K))) {
            Wd(
              ye,
              Ue,
              a,
              se
            );
            break e;
          }
          ot && ot(e, V, K);
        }
        switch (ot = K ? Tn(K) : window, e) {
          case "focusin":
            (Zd(ot) || ot.contentEditable === "true") && (Ls = ot, Uo = K, Ln = null);
            break;
          case "focusout":
            Ln = Uo = Ls = null;
            break;
          case "mousedown":
            qo = !0;
            break;
          case "contextmenu":
          case "mouseup":
          case "dragend":
            qo = !1, cf(ye, a, se);
            break;
          case "selectionchange":
            if (Zg) break;
          case "keydown":
          case "keyup":
            cf(ye, a, se);
        }
        var Ge;
        if (Eo)
          e: {
            switch (e) {
              case "compositionstart":
                var Xe = "onCompositionStart";
                break e;
              case "compositionend":
                Xe = "onCompositionEnd";
                break e;
              case "compositionupdate":
                Xe = "onCompositionUpdate";
                break e;
            }
            Xe = void 0;
          }
        else
          qs ? Xd(e, a) && (Xe = "onCompositionEnd") : e === "keydown" && a.keyCode === 229 && (Xe = "onCompositionStart");
        Xe && (Qd && a.locale !== "ko" && (qs || Xe !== "onCompositionStart" ? Xe === "onCompositionEnd" && qs && (Ge = Bd()) : (zl = se, ko = "value" in zl ? zl.value : zl.textContent, qs = !0)), ot = Ic(K, Xe), 0 < ot.length && (Xe = new Yd(
          Xe,
          e,
          null,
          a,
          se
        ), ye.push({ event: Xe, listeners: ot }), Ge ? Xe.data = Ge : (Ge = Kd(a), Ge !== null && (Xe.data = Ge)))), (Ge = Bg ? Hg(e, a) : $g(e, a)) && (Xe = Ic(K, "onBeforeInput"), 0 < Xe.length && (ot = new Yd(
          "onBeforeInput",
          "beforeinput",
          null,
          a,
          se
        ), ye.push({
          event: ot,
          listeners: Xe
        }), ot.data = Ge)), Bv(
          ye,
          e,
          K,
          a,
          se
        );
      }
      Lh(ye, t);
    });
  }
  function ri(e, t, a) {
    return {
      instance: e,
      listener: t,
      currentTarget: a
    };
  }
  function Ic(e, t) {
    for (var a = t + "Capture", s = []; e !== null; ) {
      var n = e, i = n.stateNode;
      if (n = n.tag, n !== 5 && n !== 26 && n !== 27 || i === null || (n = Mn(e, a), n != null && s.unshift(
        ri(e, n, i)
      ), n = Mn(e, t), n != null && s.push(
        ri(e, n, i)
      )), e.tag === 3) return s;
      e = e.return;
    }
    return [];
  }
  function Gv(e) {
    if (e === null) return null;
    do
      e = e.return;
    while (e && e.tag !== 5 && e.tag !== 27);
    return e || null;
  }
  function Hh(e, t, a, s, n) {
    for (var i = t._reactName, o = []; a !== null && a !== s; ) {
      var m = a, k = m.alternate, K = m.stateNode;
      if (m = m.tag, k !== null && k === s) break;
      m !== 5 && m !== 26 && m !== 27 || K === null || (k = K, n ? (K = Mn(a, i), K != null && o.unshift(
        ri(a, K, k)
      )) : n || (K = Mn(a, i), K != null && o.push(
        ri(a, K, k)
      ))), a = a.return;
    }
    o.length !== 0 && e.push({ event: t, listeners: o });
  }
  var Qv = /\r\n?/g, Vv = /\u0000|\uFFFD/g;
  function $h(e) {
    return (typeof e == "string" ? e : "" + e).replace(Qv, `
`).replace(Vv, "");
  }
  function Yh(e, t) {
    return t = $h(t), $h(e) === t;
  }
  function gt(e, t, a, s, n, i) {
    switch (a) {
      case "children":
        if (typeof s == "string")
          t === "body" || t === "textarea" && s === "" || Ds(e, s);
        else if (typeof s == "number" || typeof s == "bigint")
          t !== "body" && Ds(e, "" + s);
        else return;
        break;
      case "className":
        Bi(e, "class", s);
        break;
      case "tabIndex":
        Bi(e, "tabindex", s);
        break;
      case "dir":
      case "role":
      case "viewBox":
      case "width":
      case "height":
        Bi(e, a, s);
        break;
      case "style":
        Ud(e, s, i);
        return;
      case "data":
        if (t !== "object") {
          Bi(e, "data", s);
          break;
        }
      case "src":
      case "href":
        if (s === "" && (t !== "a" || a !== "href")) {
          e.removeAttribute(a);
          break;
        }
        if (s == null || typeof s == "function" || typeof s == "symbol" || typeof s == "boolean") {
          e.removeAttribute(a);
          break;
        }
        s = Hi(s), e.setAttribute(a, s);
        break;
      case "action":
      case "formAction":
        if (typeof s == "function") {
          e.setAttribute(
            a,
            "javascript:throw new Error('A React form was unexpectedly submitted. If you called form.submit() manually, consider using form.requestSubmit() instead. If you\\'re trying to use event.stopPropagation() in a submit event handler, consider also calling event.preventDefault().')"
          );
          break;
        } else
          typeof i == "function" && (a === "formAction" ? (t !== "input" && gt(e, t, "name", n.name, n, null), gt(
            e,
            t,
            "formEncType",
            n.formEncType,
            n,
            null
          ), gt(
            e,
            t,
            "formMethod",
            n.formMethod,
            n,
            null
          ), gt(
            e,
            t,
            "formTarget",
            n.formTarget,
            n,
            null
          )) : (gt(e, t, "encType", n.encType, n, null), gt(e, t, "method", n.method, n, null), gt(e, t, "target", n.target, n, null)));
        if (s == null || typeof s == "symbol" || typeof s == "boolean") {
          e.removeAttribute(a);
          break;
        }
        s = Hi(s), e.setAttribute(a, s);
        break;
      case "onClick":
        s != null && (e.onclick = Ja);
        return;
      case "onScroll":
        s != null && nt("scroll", e);
        return;
      case "onScrollEnd":
        s != null && nt("scrollend", e);
        return;
      case "dangerouslySetInnerHTML":
        if (s != null) {
          if (typeof s != "object" || !("__html" in s))
            throw Error(u(61));
          if (a = s.__html, a != null) {
            if (n.children != null) throw Error(u(60));
            i?.__html !== a && (e.innerHTML = a);
          }
        }
        break;
      case "multiple":
        e.multiple = s && typeof s != "function" && typeof s != "symbol";
        break;
      case "muted":
        e.muted = s && typeof s != "function" && typeof s != "symbol";
        break;
      case "suppressContentEditableWarning":
      case "suppressHydrationWarning":
      case "defaultValue":
      case "defaultChecked":
      case "innerHTML":
      case "ref":
        break;
      case "autoFocus":
        break;
      case "xlinkHref":
        if (s == null || typeof s == "function" || typeof s == "boolean" || typeof s == "symbol") {
          e.removeAttribute("xlink:href");
          break;
        }
        a = Hi(s), e.setAttributeNS(
          "http://www.w3.org/1999/xlink",
          "xlink:href",
          a
        );
        break;
      case "contentEditable":
      case "spellCheck":
      case "draggable":
      case "value":
      case "autoReverse":
      case "externalResourcesRequired":
      case "focusable":
      case "preserveAlpha":
        s != null && typeof s != "function" && typeof s != "symbol" ? e.setAttribute(a, s) : e.removeAttribute(a);
        break;
      case "inert":
      case "allowFullScreen":
      case "async":
      case "autoPlay":
      case "controls":
      case "credentialless":
      case "default":
      case "defer":
      case "disabled":
      case "disablePictureInPicture":
      case "disableRemotePlayback":
      case "formNoValidate":
      case "hidden":
      case "loop":
      case "noModule":
      case "noValidate":
      case "open":
      case "playsInline":
      case "readOnly":
      case "required":
      case "reversed":
      case "scoped":
      case "seamless":
      case "itemScope":
        s && typeof s != "function" && typeof s != "symbol" ? e.setAttribute(a, "") : e.removeAttribute(a);
        break;
      case "capture":
      case "download":
        s === !0 ? e.setAttribute(a, "") : s !== !1 && s != null && typeof s != "function" && typeof s != "symbol" ? e.setAttribute(a, s) : e.removeAttribute(a);
        break;
      case "cols":
      case "rows":
      case "size":
      case "span":
        s != null && typeof s != "function" && typeof s != "symbol" && !isNaN(s) && 1 <= s ? e.setAttribute(a, s) : e.removeAttribute(a);
        break;
      case "rowSpan":
      case "start":
        s == null || typeof s == "function" || typeof s == "symbol" || isNaN(s) ? e.removeAttribute(a) : e.setAttribute(a, s);
        break;
      case "popover":
        nt("beforetoggle", e), nt("toggle", e), Li(e, "popover", s);
        break;
      case "xlinkActuate":
        ul(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:actuate",
          s
        );
        break;
      case "xlinkArcrole":
        ul(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:arcrole",
          s
        );
        break;
      case "xlinkRole":
        ul(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:role",
          s
        );
        break;
      case "xlinkShow":
        ul(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:show",
          s
        );
        break;
      case "xlinkTitle":
        ul(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:title",
          s
        );
        break;
      case "xlinkType":
        ul(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:type",
          s
        );
        break;
      case "xmlBase":
        ul(
          e,
          "http://www.w3.org/XML/1998/namespace",
          "xml:base",
          s
        );
        break;
      case "xmlLang":
        ul(
          e,
          "http://www.w3.org/XML/1998/namespace",
          "xml:lang",
          s
        );
        break;
      case "xmlSpace":
        ul(
          e,
          "http://www.w3.org/XML/1998/namespace",
          "xml:space",
          s
        );
        break;
      case "is":
        Li(e, "is", s);
        break;
      case "innerText":
      case "textContent":
        return;
      default:
        if (!(2 < a.length) || a[0] !== "o" && a[0] !== "O" || a[1] !== "n" && a[1] !== "N")
          a = ug.get(a) || a, Li(e, a, s);
        else return;
    }
    dt = !0;
  }
  function xu(e, t, a, s, n, i) {
    switch (a) {
      case "style":
        Ud(e, s, i);
        return;
      case "dangerouslySetInnerHTML":
        if (s != null) {
          if (typeof s != "object" || !("__html" in s))
            throw Error(u(61));
          if (a = s.__html, a != null) {
            if (n.children != null) throw Error(u(60));
            i?.__html !== a && (e.innerHTML = a);
          }
        }
        break;
      case "children":
        if (typeof s == "string") Ds(e, s);
        else if (typeof s == "number" || typeof s == "bigint")
          Ds(e, "" + s);
        else return;
        break;
      case "onScroll":
        s != null && nt("scroll", e);
        return;
      case "onScrollEnd":
        s != null && nt("scrollend", e);
        return;
      case "onClick":
        s != null && (e.onclick = Ja);
        return;
      case "suppressContentEditableWarning":
      case "suppressHydrationWarning":
      case "innerHTML":
      case "ref":
        return;
      case "innerText":
      case "textContent":
        return;
      default:
        if (!kd.hasOwnProperty(a))
          e: {
            if (a[0] === "o" && a[1] === "n" && (n = a.endsWith("Capture"), i = a.slice(2, n ? a.length - 7 : void 0), t = e[ha] || null, t = t != null ? t[a] : null, typeof t == "function" && e.removeEventListener(i, t, n), typeof s == "function")) {
              typeof t != "function" && t !== null && (a in e ? e[a] = null : e.hasAttribute(a) && e.removeAttribute(a)), e.addEventListener(i, s, n);
              break e;
            }
            dt = !0, a in e ? e[a] = s : s === !0 ? e.setAttribute(a, "") : Li(e, a, s);
          }
        return;
    }
    dt = !0;
  }
  function aa(e, t, a) {
    switch (t) {
      case "div":
      case "span":
      case "svg":
      case "path":
      case "a":
      case "g":
      case "p":
      case "li":
        break;
      case "img":
        nt("error", e), nt("load", e);
        var s = !1, n = !1, i;
        for (i in a)
          if (a.hasOwnProperty(i)) {
            var o = a[i];
            if (o != null)
              switch (i) {
                case "src":
                  s = !0;
                  break;
                case "srcSet":
                  n = !0;
                  break;
                case "children":
                case "dangerouslySetInnerHTML":
                  throw Error(u(137, t));
                default:
                  gt(e, t, i, o, a, null);
              }
          }
        n && gt(e, t, "srcSet", a.srcSet, a, null), s && gt(e, t, "src", a.src, a, null);
        return;
      case "input":
        nt("invalid", e);
        var m = i = o = n = null, k = null, K = null;
        for (s in a)
          if (a.hasOwnProperty(s)) {
            var se = a[s];
            if (se != null)
              switch (s) {
                case "name":
                  n = se;
                  break;
                case "type":
                  o = se;
                  break;
                case "checked":
                  k = se;
                  break;
                case "defaultChecked":
                  K = se;
                  break;
                case "value":
                  i = se;
                  break;
                case "defaultValue":
                  m = se;
                  break;
                case "children":
                case "dangerouslySetInnerHTML":
                  if (se != null)
                    throw Error(u(137, t));
                  break;
                default:
                  gt(e, t, s, se, a, null);
              }
          }
        Ad(
          e,
          i,
          m,
          k,
          K,
          o,
          n,
          !1
        );
        return;
      case "select":
        nt("invalid", e), s = o = i = null;
        for (n in a)
          if (a.hasOwnProperty(n) && (m = a[n], m != null))
            switch (n) {
              case "value":
                i = m;
                break;
              case "defaultValue":
                o = m;
                break;
              case "multiple":
                s = m;
              default:
                gt(e, t, n, m, a, null);
            }
        t = i, a = o, e.multiple = !!s, t != null ? Os(e, !!s, t, !1) : a != null && Os(e, !!s, a, !0);
        return;
      case "textarea":
        nt("invalid", e), i = n = s = null;
        for (o in a)
          if (a.hasOwnProperty(o) && (m = a[o], m != null))
            switch (o) {
              case "value":
                s = m;
                break;
              case "defaultValue":
                n = m;
                break;
              case "children":
                i = m;
                break;
              case "dangerouslySetInnerHTML":
                if (m != null) throw Error(u(91));
                break;
              default:
                gt(e, t, o, m, a, null);
            }
        Dd(e, s, n, i);
        return;
      case "option":
        for (k in a)
          if (a.hasOwnProperty(k) && (s = a[k], s != null))
            switch (k) {
              case "selected":
                e.selected = s && typeof s != "function" && typeof s != "symbol";
                break;
              default:
                gt(e, t, k, s, a, null);
            }
        return;
      case "dialog":
        nt("beforetoggle", e), nt("toggle", e), nt("cancel", e), nt("close", e);
        break;
      case "iframe":
      case "object":
        nt("load", e);
        break;
      case "video":
      case "audio":
        for (s = 0; s < oi.length; s++)
          nt(oi[s], e);
        break;
      case "image":
        nt("error", e), nt("load", e);
        break;
      case "details":
        nt("toggle", e);
        break;
      case "embed":
      case "source":
      case "link":
        nt("error", e), nt("load", e);
      case "area":
      case "base":
      case "br":
      case "col":
      case "hr":
      case "keygen":
      case "meta":
      case "param":
      case "track":
      case "wbr":
      case "menuitem":
        for (K in a)
          if (a.hasOwnProperty(K) && (s = a[K], s != null))
            switch (K) {
              case "children":
              case "dangerouslySetInnerHTML":
                throw Error(u(137, t));
              default:
                gt(e, t, K, s, a, null);
            }
        return;
      default:
        if (jo(t)) {
          for (se in a)
            a.hasOwnProperty(se) && (s = a[se], s !== void 0 && xu(
              e,
              t,
              se,
              s,
              a,
              void 0
            ));
          return;
        }
    }
    for (m in a)
      a.hasOwnProperty(m) && (s = a[m], s != null && gt(e, t, m, s, a, null));
  }
  var Iv = {};
  function Xv(e, t, a, s) {
    switch (t) {
      case "div":
      case "span":
      case "svg":
      case "path":
      case "a":
      case "g":
      case "p":
      case "li":
        break;
      case "input":
        var n = null, i = null, o = null, m = null, k = null, K = null, se = null;
        for (te in a) {
          var ye = a[te];
          if (a.hasOwnProperty(te) && ye != null)
            switch (te) {
              case "checked":
                break;
              case "value":
                break;
              case "defaultValue":
                k = ye;
              default:
                s.hasOwnProperty(te) || gt(e, t, te, null, s, ye);
            }
        }
        for (var V in s) {
          var te = s[V];
          if (ye = a[V], s.hasOwnProperty(V) && (te != null || ye != null))
            switch (V) {
              case "type":
                te !== ye && (dt = !0), i = te;
                break;
              case "name":
                te !== ye && (dt = !0), n = te;
                break;
              case "checked":
                te !== ye && (dt = !0), K = te;
                break;
              case "defaultChecked":
                te !== ye && (dt = !0), se = te;
                break;
              case "value":
                te !== ye && (dt = !0), o = te;
                break;
              case "defaultValue":
                te !== ye && (dt = !0), m = te;
                break;
              case "children":
              case "dangerouslySetInnerHTML":
                if (te != null)
                  throw Error(u(137, t));
                break;
              default:
                te !== ye && gt(
                  e,
                  t,
                  V,
                  te,
                  s,
                  ye
                );
            }
        }
        xo(
          e,
          o,
          m,
          k,
          K,
          se,
          i,
          n
        );
        return;
      case "select":
        te = o = m = V = null;
        for (i in a)
          if (k = a[i], a.hasOwnProperty(i) && k != null)
            switch (i) {
              case "value":
                break;
              case "multiple":
                te = k;
              default:
                s.hasOwnProperty(i) || gt(
                  e,
                  t,
                  i,
                  null,
                  s,
                  k
                );
            }
        for (n in s)
          if (i = s[n], k = a[n], s.hasOwnProperty(n) && (i != null || k != null))
            switch (n) {
              case "value":
                i !== k && (dt = !0), V = i;
                break;
              case "defaultValue":
                i !== k && (dt = !0), m = i;
                break;
              case "multiple":
                i !== k && (dt = !0), o = i;
              default:
                i !== k && gt(
                  e,
                  t,
                  n,
                  i,
                  s,
                  k
                );
            }
        t = m, a = o, s = te, V != null ? Os(e, !!a, V, !1) : !!s != !!a && (t != null ? Os(e, !!a, t, !0) : Os(e, !!a, a ? [] : "", !1));
        return;
      case "textarea":
        te = V = null;
        for (m in a)
          if (n = a[m], a.hasOwnProperty(m) && n != null && !s.hasOwnProperty(m))
            switch (m) {
              case "value":
                break;
              case "children":
                break;
              default:
                gt(e, t, m, null, s, n);
            }
        for (o in s)
          if (n = s[o], i = a[o], s.hasOwnProperty(o) && (n != null || i != null))
            switch (o) {
              case "value":
                n !== i && (dt = !0), V = n;
                break;
              case "defaultValue":
                n !== i && (dt = !0), te = n;
                break;
              case "children":
                break;
              case "dangerouslySetInnerHTML":
                if (n != null) throw Error(u(91));
                break;
              default:
                n !== i && gt(e, t, o, n, s, i);
            }
        Od(e, V, te);
        return;
      case "option":
        for (var Te in a)
          if (V = a[Te], a.hasOwnProperty(Te) && V != null && !s.hasOwnProperty(Te))
            switch (Te) {
              case "selected":
                e.selected = !1;
                break;
              default:
                gt(
                  e,
                  t,
                  Te,
                  null,
                  s,
                  V
                );
            }
        for (k in s)
          if (V = s[k], te = a[k], s.hasOwnProperty(k) && V !== te && (V != null || te != null))
            switch (k) {
              case "selected":
                V !== te && (dt = !0), e.selected = V && typeof V != "function" && typeof V != "symbol";
                break;
              default:
                gt(
                  e,
                  t,
                  k,
                  V,
                  s,
                  te
                );
            }
        return;
      case "img":
      case "link":
      case "area":
      case "base":
      case "br":
      case "col":
      case "embed":
      case "hr":
      case "keygen":
      case "meta":
      case "param":
      case "source":
      case "track":
      case "wbr":
      case "menuitem":
        for (var He in a)
          V = a[He], a.hasOwnProperty(He) && V != null && !s.hasOwnProperty(He) && gt(e, t, He, null, s, V);
        for (K in s)
          if (V = s[K], te = a[K], s.hasOwnProperty(K) && V !== te && (V != null || te != null))
            switch (K) {
              case "children":
              case "dangerouslySetInnerHTML":
                if (V != null)
                  throw Error(u(137, t));
                break;
              default:
                gt(
                  e,
                  t,
                  K,
                  V,
                  s,
                  te
                );
            }
        return;
      default:
        if (jo(t)) {
          for (var Fe in a)
            V = a[Fe], a.hasOwnProperty(Fe) && V !== void 0 && !s.hasOwnProperty(Fe) && xu(
              e,
              t,
              Fe,
              void 0,
              s,
              V
            );
          for (se in s)
            V = s[se], te = a[se], !s.hasOwnProperty(se) || V === te || V === void 0 && te === void 0 || xu(
              e,
              t,
              se,
              V,
              s,
              te
            );
          return;
        }
    }
    for (var X in a)
      V = a[X], a.hasOwnProperty(X) && V != null && !s.hasOwnProperty(X) && gt(e, t, X, null, s, V);
    for (ye in s)
      V = s[ye], te = a[ye], !s.hasOwnProperty(ye) || V === te || V == null && te == null || gt(e, t, ye, V, s, te);
  }
  function Gh(e) {
    switch (e) {
      case "css":
      case "script":
      case "font":
      case "img":
      case "image":
      case "input":
      case "link":
        return !0;
      default:
        return !1;
    }
  }
  function Kv() {
    if (typeof performance.getEntriesByType == "function") {
      for (var e = 0, t = 0, a = performance.getEntriesByType("resource"), s = 0; s < a.length; s++) {
        var n = a[s], i = n.transferSize, o = n.initiatorType, m = n.duration;
        if (i && m && Gh(o)) {
          for (o = 0, m = n.responseEnd, s += 1; s < a.length; s++) {
            var k = a[s], K = k.startTime;
            if (K > m) break;
            var se = k.transferSize, ye = k.initiatorType;
            se && Gh(ye) && (k = k.responseEnd, o += se * (k < m ? 1 : (m - K) / (k - K)));
          }
          if (--s, t += 8 * (i + o) / (n.duration / 1e3), e++, 10 < e) break;
        }
      }
      if (0 < e) return t / e / 1e6;
    }
    return navigator.connection && (e = navigator.connection.downlink, typeof e == "number") ? e : 5;
  }
  var wu = null, ju = null;
  function ui(e) {
    return e.nodeType === 9 ? e : e.ownerDocument;
  }
  function Qh(e) {
    switch (e) {
      case "http://www.w3.org/2000/svg":
        return 1;
      case "http://www.w3.org/1998/Math/MathML":
        return 2;
      default:
        return 0;
    }
  }
  function Vh(e, t) {
    if (e === 0)
      switch (t) {
        case "svg":
          return 1;
        case "math":
          return 2;
        default:
          return 0;
      }
    return e === 1 && t === "foreignObject" ? 0 : e;
  }
  function Ih(e, t, a, s) {
    return a = ui(
      a
    ).createElement(e), a[Jt] = s, a[ha] = t, aa(a, e, t), Xt(a), a;
  }
  function bu(e, t) {
    return e === "textarea" || e === "noscript" || typeof t.children == "string" || typeof t.children == "number" || typeof t.children == "bigint" || typeof t.dangerouslySetInnerHTML == "object" && t.dangerouslySetInnerHTML !== null && t.dangerouslySetInnerHTML.__html != null;
  }
  var Nu = null;
  function Zv() {
    var e = window.event;
    return e && e.type === "popstate" ? e === Nu ? !1 : (Nu = e, !0) : (Nu = null, !1);
  }
  var Su = typeof setTimeout == "function" ? setTimeout : void 0, Wv = typeof clearTimeout == "function" ? clearTimeout : void 0, Xh = typeof Promise == "function" ? Promise : void 0, Kh = typeof requestAnimationFrame == "function" ? requestAnimationFrame : Su, Jv = typeof queueMicrotask == "function" ? queueMicrotask : typeof Xh < "u" ? function(e) {
    return Xh.resolve(null).then(e).catch(Fv);
  } : Su;
  function Fv(e) {
    setTimeout(function() {
      throw e;
    });
  }
  function Xl(e) {
    return e === "head";
  }
  function Zh(e, t) {
    var a = t, s = 0;
    do {
      var n = a.nextSibling;
      if (e.removeChild(a), n && n.nodeType === 8)
        if (a = n.data, a === "/$" || a === "/&") {
          if (s === 0) {
            e.removeChild(n), vn(t);
            return;
          }
          s--;
        } else if (a === "$" || a === "$?" || a === "$~" || a === "$!" || a === "&")
          s++;
        else if (a === "html")
          Au(
            e.ownerDocument.documentElement
          );
        else if (a === "head") {
          a = e.ownerDocument.head, Au(a);
          for (var i = a.firstChild; i; ) {
            var o = i.nextSibling, m = i.nodeName;
            i[_n] || m === "SCRIPT" || m === "STYLE" || m === "LINK" && i.rel.toLowerCase() === "stylesheet" || a.removeChild(i), i = o;
          }
        } else
          a === "body" && Au(e.ownerDocument.body);
      a = n;
    } while (a);
    vn(t);
  }
  function Wh(e, t) {
    var a = e;
    e = 0;
    do {
      var s = a.nextSibling;
      if (a.nodeType === 1 ? t ? (a._stashedDisplay = a.style.display, a.style.display = "none") : (a.style.display = a._stashedDisplay || "", a.getAttribute("style") === "" && a.removeAttribute("style")) : a.nodeType === 3 && (t ? (a._stashedText = a.nodeValue, a.nodeValue = "") : a.nodeValue = a._stashedText || ""), s && s.nodeType === 8)
        if (a = s.data, a === "/$") {
          if (e === 0) break;
          e--;
        } else
          a !== "$" && a !== "$?" && a !== "$~" && a !== "$!" || e++;
      a = s;
    } while (a);
  }
  function Jh(e, t, a) {
    if (t = CSS.escape(t) !== t ? "r-" + btoa(t).replace(/=/g, "") : t, e.style.viewTransitionName = t, a != null && (e.style.viewTransitionClass = a), a = getComputedStyle(e), a.display === "inline") {
      if (t = e.getClientRects(), t.length === 1) var s = 1;
      else
        for (var n = s = 0; n < t.length; n++) {
          var i = t[n];
          0 < i.width && 0 < i.height && s++;
        }
      s === 1 && (e = e.style, e.display = t.length === 1 ? "inline-block" : "block", e.marginTop = "-" + a.paddingTop, e.marginBottom = "-" + a.paddingBottom);
    }
  }
  function Fh(e, t) {
    e = e.style, t = t.style;
    var a = t != null ? t.hasOwnProperty("viewTransitionName") ? t.viewTransitionName : t.hasOwnProperty("view-transition-name") ? t["view-transition-name"] : null : null;
    e.viewTransitionName = a == null || typeof a == "boolean" ? "" : ("" + a).trim(), a = t != null ? t.hasOwnProperty("viewTransitionClass") ? t.viewTransitionClass : t.hasOwnProperty("view-transition-class") ? t["view-transition-class"] : null : null, e.viewTransitionClass = a == null || typeof a == "boolean" ? "" : ("" + a).trim(), e.display === "inline-block" && (t == null ? e.display = e.margin = "" : (a = t.display, e.display = a == null || typeof a == "boolean" ? "" : a, a = t.margin, a != null ? e.margin = a : (a = t.hasOwnProperty("marginTop") ? t.marginTop : t["margin-top"], e.marginTop = a == null || typeof a == "boolean" ? "" : a, t = t.hasOwnProperty("marginBottom") ? t.marginBottom : t["margin-bottom"], e.marginBottom = t == null || typeof t == "boolean" ? "" : t)));
  }
  function Pv(e, t, a) {
    return a = a.ownerDocument.defaultView, {
      rect: e,
      abs: t.position === "absolute" || t.position === "fixed",
      clip: t.clipPath !== "none" || t.overflow !== "visible" || t.filter !== "none" || t.mask !== "none" || t.mask !== "none" || t.borderRadius !== "0px",
      view: 0 <= e.bottom && 0 <= e.right && e.top <= a.innerHeight && e.left <= a.innerWidth
    };
  }
  function Cu(e) {
    var t = e.getBoundingClientRect(), a = getComputedStyle(e);
    return Pv(t, a, e);
  }
  function ex(e) {
    return e.documentElement.clientHeight;
  }
  function tx(e) {
    this.addEventListener("load", e), this.addEventListener("error", e);
  }
  function ax(e, t, a, s, n, i, o, m, k) {
    var K = t.nodeType === 9 ? t : t.ownerDocument;
    try {
      var se = K.startViewTransition({
        update: function() {
          var V = K.defaultView, te = V.navigation && V.navigation.transition, Te = K.fonts.status;
          s();
          var He = [];
          if (Te === "loaded" && (ex(K), K.fonts.status === "loading" && He.push(K.fonts.ready)), Te = He.length, e !== null)
            for (var Fe = e.suspenseyImages, X = 0, B = 0; B < Fe.length; B++) {
              var F = Fe[B];
              if (!F.complete) {
                var he = F.getBoundingClientRect();
                if (0 < he.bottom && 0 < he.right && he.top < V.innerHeight && he.left < V.innerWidth) {
                  if (X += xp(F), X > Zc) {
                    He.length = Te;
                    break;
                  }
                  F = new Promise(
                    tx.bind(F)
                  ), He.push(F);
                }
              }
            }
          if (0 < He.length)
            return V = Promise.race([
              Promise.all(He),
              new Promise(function(Ue) {
                return setTimeout(Ue, 500);
              })
            ]).then(n, n), (te ? Promise.allSettled([te.finished, V]) : V).then(i, i);
          if (n(), te)
            return te.finished.then(
              i,
              i
            );
          i();
        },
        types: a
      });
      K.__reactViewTransition = se;
      var ye = [];
      return se.ready.then(
        function() {
          for (var V = K.documentElement.getAnimations({
            subtree: !0
          }), te = 0; te < V.length; te++) {
            var Te = V[te], He = Te.effect, Fe = He.pseudoElement;
            if (Fe != null && Fe.startsWith("::view-transition")) {
              ye.push(Te), Te = He.getKeyframes();
              for (var X = Fe = void 0, B = !0, F = 0; F < Te.length; F++) {
                var he = Te[F], Ue = he.width;
                if (Fe === void 0) Fe = Ue;
                else if (Fe !== Ue) {
                  B = !1;
                  break;
                }
                if (Ue = he.height, X === void 0) X = Ue;
                else if (X !== Ue) {
                  B = !1;
                  break;
                }
                delete he.width, delete he.height, he.transform === "none" && delete he.transform;
              }
              B && Fe !== void 0 && X !== void 0 && (He.setKeyframes(Te), B = getComputedStyle(
                He.target,
                He.pseudoElement
              ), B.width !== Fe || B.height !== X) && (B = Te[0], B.width = Fe, B.height = X, B = Te[Te.length - 1], B.width = Fe, B.height = X, He.setKeyframes(Te));
            }
          }
          o();
        },
        function(V) {
          K.__reactViewTransition === se && (K.__reactViewTransition = null);
          try {
            if (typeof V == "object" && V !== null)
              switch (V.name) {
                case "InvalidStateError":
                  (V.message === "View transition was skipped because document visibility state is hidden." || V.message === "Skipping view transition because document visibility state has become hidden." || V.message === "Skipping view transition because viewport size changed." || V.message === "Transition was aborted because of invalid state") && (V = null);
              }
            V !== null && k(V);
          } finally {
            s(), n(), o();
          }
        }
      ), se.finished.finally(function() {
        for (var V = 0; V < ye.length; V++)
          ye[V].cancel();
        K.__reactViewTransition === se && (K.__reactViewTransition = null), m();
      }), se;
    } catch {
      return s(), n(), o(), null;
    }
  }
  function Ss(e, t) {
    this._scope = document.documentElement, this._selector = "::view-transition-" + e + "(" + t + ")";
  }
  Ss.prototype.animate = function(e, t) {
    return t = typeof t == "number" ? { duration: t } : _({}, t), t.pseudoElement = this._selector, this._scope.animate(e, t);
  }, Ss.prototype.getAnimations = function() {
    for (var e = this._scope, t = this._selector, a = e.getAnimations({ subtree: !0 }), s = [], n = 0; n < a.length; n++) {
      var i = a[n].effect;
      i !== null && i.target === e && i.pseudoElement === t && s.push(a[n]);
    }
    return s;
  }, Ss.prototype.getComputedStyle = function() {
    return getComputedStyle(this._scope, this._selector);
  };
  function Ph(e) {
    return {
      name: e,
      group: new Ss("group", e),
      imagePair: new Ss("image-pair", e),
      old: new Ss("old", e),
      new: new Ss("new", e)
    };
  }
  function Ma(e) {
    this._fragmentFiber = e, this._observers = this._eventListeners = null;
  }
  Ma.prototype.addEventListener = function(e, t, a) {
    var s = null, n = null;
    if (!(a != null && typeof a != "boolean" && (s = a.signal || null, s !== null && s.aborted))) {
      this._eventListeners === null && (this._eventListeners = []);
      var i = this._eventListeners;
      if (tp(i, e, t, a) === -1) {
        var o = this, m = t;
        a != null && typeof a != "boolean" && a.once === !0 && (m = function(k) {
          o.removeEventListener(
            e,
            t,
            a
          ), typeof t == "function" ? t.call(this, k) : t.handleEvent(k);
        }), s !== null && (n = o.removeEventListener.bind(
          o,
          e,
          t,
          a
        ), s.addEventListener("abort", n, { once: !0 }), n = s.removeEventListener.bind(s, "abort", n)), s = fn(a), i.push({
          type: e,
          listener: t,
          optionsOrUseCapture: a,
          attachedListener: m,
          cleanup: n
        }), v(
          this._fragmentFiber.child,
          !1,
          lx,
          e,
          m,
          s
        );
      }
      this._eventListeners = i;
    }
  };
  function lx(e, t, a, s) {
    return g(e).addEventListener(
      t,
      a,
      s
    ), !1;
  }
  Ma.prototype.removeEventListener = function(e, t, a) {
    var s = this._eventListeners;
    if (s !== null && (t = tp(
      s,
      e,
      t,
      a
    ), t !== -1)) {
      var n = s[t];
      a = n.attachedListener;
      var i = n.cleanup;
      n = fn(n.optionsOrUseCapture), v(
        this._fragmentFiber.child,
        !1,
        sx,
        e,
        a,
        n
      ), s.splice(t, 1), i !== null && i();
    }
  };
  function sx(e, t, a, s) {
    return g(e).removeEventListener(
      t,
      a,
      s
    ), !1;
  }
  function fn(e) {
    return e != null && typeof e != "boolean" && (e.once === !0 || e.signal instanceof AbortSignal) ? { capture: e.capture, passive: e.passive } : e;
  }
  function ep(e) {
    return e == null ? "c=0" : typeof e == "boolean" ? "c=" + (e ? "1" : "0") : "c=" + (e.capture ? "1" : "0");
  }
  function tp(e, t, a, s) {
    if (e.length === 0) return -1;
    s = ep(s);
    for (var n = 0; n < e.length; n++) {
      var i = e[n];
      if (i.type === t && i.listener === a && ep(i.optionsOrUseCapture) === s)
        return n;
    }
    return -1;
  }
  Ma.prototype.dispatchEvent = function(e) {
    var t = S(
      this._fragmentFiber
    );
    if (t === null) return !0;
    t = g(t);
    var a = this._eventListeners;
    if (a !== null && 0 < a.length || !e.bubbles) {
      var s = t.nodeType === 9 ? t.createComment("") : document.createTextNode("");
      if (a)
        for (var n = 0; n < a.length; n++) {
          var i = a[n];
          s.addEventListener(
            i.type,
            i.attachedListener,
            fn(i.optionsOrUseCapture)
          );
        }
      if (t.appendChild(s), e = s.dispatchEvent(e), a)
        for (n = 0; n < a.length; n++)
          i = a[n], s.removeEventListener(
            i.type,
            i.attachedListener,
            fn(i.optionsOrUseCapture)
          );
      return t.removeChild(s), e;
    }
    return t.dispatchEvent(e);
  }, Ma.prototype.focus = function(e) {
    v(
      this._fragmentFiber.child,
      !0,
      ap,
      e,
      void 0,
      void 0
    );
  };
  function ap(e, t) {
    return e.tag === 6 ? !1 : (e = g(e), yx(e, t));
  }
  Ma.prototype.focusLast = function(e) {
    var t = [];
    v(
      this._fragmentFiber.child,
      !0,
      ku,
      t,
      void 0,
      void 0
    );
    for (var a = t.length - 1; 0 <= a && !ap(t[a], e); a--) ;
  };
  function ku(e, t) {
    return t.push(e), !1;
  }
  Ma.prototype.blur = function() {
    var e = S(
      this._fragmentFiber
    );
    e !== null && (e = g(e), e = ui(e).activeElement, e !== null && v(
      this._fragmentFiber.child,
      !1,
      nx,
      e,
      void 0,
      void 0
    ));
  };
  function nx(e, t) {
    return e.tag === 6 ? !1 : (e = g(e), e === t || e.contains(t) ? (t.blur(), !0) : !1);
  }
  Ma.prototype.observeUsing = function(e) {
    this._observers === null && (this._observers = /* @__PURE__ */ new Set()), this._observers.add(e), v(
      this._fragmentFiber.child,
      !1,
      ix,
      e,
      void 0,
      void 0
    );
  };
  function ix(e, t) {
    return e.tag === 6 || (e = g(e), t.observe(e)), !1;
  }
  Ma.prototype.unobserveUsing = function(e) {
    var t = this._observers;
    if (t !== null && t.has(e)) {
      t.delete(e), v(
        this._fragmentFiber.child,
        !1,
        cx,
        e,
        void 0,
        void 0
      );
      for (var a = t = 0; a < Za.length; a++) {
        var s = Za[a];
        s.fragmentInstance === this && s.observer === e ? e.unobserve(s.instance) : Za[t++] = s;
      }
      Za.length = t;
    }
  };
  function cx(e, t) {
    return e.tag === 6 || (e = g(e), t.unobserve(e)), !1;
  }
  var Za = [], zu = !1;
  function ox(e, t, a) {
    Za.push({
      fragmentInstance: e,
      observer: t,
      instance: a
    }), zu || (zu = !0, gx(function() {
      zu = !1;
      var s = Za;
      Za = [];
      for (var n = 0; n < s.length; n++) {
        var i = s[n];
        i.observer.unobserve(i.instance);
      }
    }));
  }
  Ma.prototype.getClientRects = function() {
    var e = [];
    return v(
      this._fragmentFiber.child,
      !1,
      rx,
      e,
      void 0,
      void 0
    ), e;
  };
  function rx(e, t) {
    if (e.tag === 6) {
      e = e.stateNode;
      var a = e.ownerDocument.createRange();
      a.selectNodeContents(e), t.push.apply(t, a.getClientRects());
    } else
      e = g(e), t.push.apply(t, e.getClientRects());
    return !1;
  }
  Ma.prototype.getRootNode = function(e) {
    var t = S(
      this._fragmentFiber
    );
    return t === null ? this : g(t).getRootNode(e);
  }, Ma.prototype.compareDocumentPosition = function(e) {
    var t = S(
      this._fragmentFiber
    );
    if (t === null) return Node.DOCUMENT_POSITION_DISCONNECTED;
    var a = [];
    v(
      this._fragmentFiber.child,
      !1,
      ku,
      a,
      void 0,
      void 0
    );
    var s = g(t);
    if (a.length === 0) {
      if (a = s, H(this._fragmentFiber)) {
        e: {
          for (t = this._fragmentFiber.return; t !== null; ) {
            if (t.tag === 4) {
              t = t.stateNode.containerInfo;
              break e;
            }
            if (t.tag === 3 || t.tag === 5 || t.tag === 27)
              break;
            t = t.return;
          }
          t = null;
        }
        t != null && (a = t);
      }
      t = this._fragmentFiber;
      var n = s = a.compareDocumentPosition(e);
      return a === e ? n = Node.DOCUMENT_POSITION_CONTAINS : s & Node.DOCUMENT_POSITION_CONTAINED_BY && (a = A(t)[1], a === null ? n = Node.DOCUMENT_POSITION_PRECEDING : (e = g(a).compareDocumentPosition(
        e
      ), n = e === 0 || e & Node.DOCUMENT_POSITION_FOLLOWING ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING)), n |= Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC;
    }
    t = g(a[0]), n = g(a[a.length - 1]);
    var i = H(this._fragmentFiber) ? t.parentElement : s;
    if (i == null)
      return Node.DOCUMENT_POSITION_DISCONNECTED;
    s = i.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_CONTAINED_BY, i = i.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_CONTAINED_BY;
    var o = t.compareDocumentPosition(e), m = n.compareDocumentPosition(e), k = o & Node.DOCUMENT_POSITION_CONTAINED_BY || m & Node.DOCUMENT_POSITION_CONTAINED_BY;
    return m = s && i && o & Node.DOCUMENT_POSITION_FOLLOWING && m & Node.DOCUMENT_POSITION_PRECEDING, t = s && t === e || i && n === e || k || m ? Node.DOCUMENT_POSITION_CONTAINED_BY : !s && t === e || !i && n === e ? Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC : o, t & Node.DOCUMENT_POSITION_DISCONNECTED || t & Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC || ux(
      t,
      this._fragmentFiber,
      a[0],
      a[a.length - 1],
      e
    ) ? t : Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC;
  };
  function ux(e, t, a, s, n) {
    var i = ls(n);
    if (e & Node.DOCUMENT_POSITION_CONTAINED_BY) {
      if (a = !!i)
        e: {
          for (; i !== null; ) {
            if (i.tag === 7 && (i === t || i.alternate === t)) {
              a = !0;
              break e;
            }
            i = i.return;
          }
          a = !1;
        }
      return a;
    }
    if (e & Node.DOCUMENT_POSITION_CONTAINS) {
      if (i === null)
        return i = n.ownerDocument, n === i || n === i.documentElement || n === i.body;
      e: {
        for (i = t, t = S(t); i !== null; ) {
          if (!(i.tag !== 5 && i.tag !== 3 && i.tag !== 27 || i !== t && i.alternate !== t)) {
            i = !0;
            break e;
          }
          i = i.return;
        }
        i = !1;
      }
      return i;
    }
    return e & Node.DOCUMENT_POSITION_PRECEDING ? ((t = !!i) && !(t = i === a) && (t = ae(
      a,
      i,
      P
    ), t === null ? t = !1 : (v(
      t,
      !0,
      G,
      i,
      a
    ), i = w, w = null, t = i !== null)), t) : e & Node.DOCUMENT_POSITION_FOLLOWING ? ((t = !!i) && !(t = i === s) && (t = ae(
      s,
      i,
      P
    ), t === null ? t = !1 : (v(
      t,
      !0,
      O,
      i,
      s
    ), i = w, Q = w = null, t = i !== null)), t) : !1;
  }
  function lp(e, t) {
    var a = e.ownerDocument.createRange();
    a.selectNodeContents(e), e = a.getBoundingClientRect(), window.scrollTo(
      window.scrollX + e.left,
      t ? window.scrollY + e.top : window.scrollY + e.bottom - window.innerHeight
    );
  }
  Ma.prototype.scrollIntoView = function(e) {
    if (typeof e == "object") throw Error(u(566));
    var t = [];
    v(
      this._fragmentFiber.child,
      !1,
      ku,
      t,
      void 0,
      void 0
    );
    var a = e !== !1;
    if (t.length === 0) {
      var s = A(
        this._fragmentFiber
      );
      if (s = a ? s[1] || s[0] || S(this._fragmentFiber) : s[0] || s[1], s === null) return;
      if (s.tag === 6) {
        e = g(s), lp(e, a);
        return;
      }
      if (s = g(s), s.nodeType !== 9) {
        if (s.nodeType === 11) {
          a = "host" in s ? s.host : null, a !== null && a.scrollIntoView(e);
          return;
        }
        s.scrollIntoView(e);
      }
    }
    for (s = a ? t.length - 1 : 0; s !== (a ? -1 : t.length); ) {
      var n = t[s];
      n.tag === 6 ? (n = g(n), lp(n, a)) : g(n).scrollIntoView(e), s += a ? -1 : 1;
    }
  };
  function dx(e, t) {
    return e = g(e), sp(e, t), !1;
  }
  function sp(e, t) {
    e.reactFragments == null && (e.reactFragments = /* @__PURE__ */ new Set()), e.reactFragments.add(t);
  }
  function np(e, t) {
    var a = t._eventListeners;
    if (a !== null)
      for (var s = 0; s < a.length; s++) {
        var n = a[s];
        e.addEventListener(
          n.type,
          n.attachedListener,
          fn(n.optionsOrUseCapture)
        );
      }
    e.nodeType !== 3 && (a = t._observers, a !== null && a.forEach(function(i) {
      for (var o = 0, m = 0; m < Za.length; m++) {
        var k = Za[m];
        (k.fragmentInstance !== t || k.observer !== i || k.instance !== e) && (Za[o++] = k);
      }
      Za.length = o, i.observe(e);
    }), sp(e, t));
  }
  function fx(e, t) {
    var a = t._eventListeners;
    if (a !== null)
      for (var s = 0; s < a.length; s++) {
        var n = a[s];
        e.removeEventListener(
          n.type,
          n.attachedListener,
          fn(n.optionsOrUseCapture)
        );
      }
    e.nodeType !== 3 && (a = t._observers, a !== null && a.forEach(function(i) {
      typeof i.rootMargin == "string" ? ox(
        t,
        i,
        e
      ) : i.unobserve(e);
    }), e.reactFragments != null && e.reactFragments.delete(t));
  }
  function _u(e) {
    var t = e.firstChild;
    for (t && t.nodeType === 10 && (t = t.nextSibling); t; ) {
      var a = t;
      switch (t = t.nextSibling, a.nodeName) {
        case "HTML":
        case "HEAD":
        case "BODY":
          _u(a), qi(a);
          continue;
        case "SCRIPT":
        case "STYLE":
          continue;
        case "LINK":
          if (a.rel.toLowerCase() === "stylesheet") continue;
      }
      e.removeChild(a);
    }
  }
  function mx(e, t, a, s) {
    for (; e.nodeType === 1; ) {
      var n = a;
      if (e.nodeName.toLowerCase() !== t.toLowerCase()) {
        if (!s && (e.nodeName !== "INPUT" || e.type !== "hidden"))
          break;
      } else if (s) {
        if (!e[_n])
          switch (t) {
            case "meta":
              if (!e.hasAttribute("itemprop")) break;
              return e;
            case "link":
              if (i = e.getAttribute("rel"), i === "stylesheet" && e.hasAttribute("data-precedence"))
                break;
              if (i !== n.rel || e.getAttribute("href") !== (n.href == null || n.href === "" ? null : n.href) || e.getAttribute("crossorigin") !== (n.crossOrigin == null ? null : n.crossOrigin) || e.getAttribute("title") !== (n.title == null ? null : n.title))
                break;
              return e;
            case "style":
              if (e.hasAttribute("data-precedence")) break;
              return e;
            case "script":
              if (i = e.getAttribute("src"), (i !== (n.src == null ? null : n.src) || e.getAttribute("type") !== (n.type == null ? null : n.type) || e.getAttribute("crossorigin") !== (n.crossOrigin == null ? null : n.crossOrigin)) && i && e.hasAttribute("async") && !e.hasAttribute("itemprop"))
                break;
              return e;
            default:
              return e;
          }
      } else if (t === "input" && e.type === "hidden") {
        var i = n.name == null ? null : "" + n.name;
        if (n.type === "hidden" && e.getAttribute("name") === i)
          return e;
      } else return e;
      if (e = $a(e.nextSibling), e === null) break;
    }
    return null;
  }
  function hx(e, t, a) {
    if (t === "") return null;
    for (; e.nodeType !== 3; )
      if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !a || (e = $a(e.nextSibling), e === null)) return null;
    return e;
  }
  function ip(e, t) {
    for (; e.nodeType !== 8; )
      if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !t || (e = $a(e.nextSibling), e === null)) return null;
    return e;
  }
  function Tu(e) {
    return e.data === "$?" || e.data === "$~";
  }
  function Mu(e) {
    return e.data === "$!" || e.data === "$?" && e.ownerDocument.readyState !== "loading";
  }
  function px(e, t) {
    var a = e.ownerDocument;
    if (e.data === "$~") e._reactRetry = t;
    else if (e.data !== "$?" || a.readyState !== "loading")
      t();
    else {
      var s = function() {
        t(), a.removeEventListener("DOMContentLoaded", s);
      };
      a.addEventListener("DOMContentLoaded", s), e._reactRetry = s;
    }
  }
  function $a(e) {
    for (; e != null; e = e.nextSibling) {
      var t = e.nodeType;
      if (t === 1 || t === 3) break;
      if (t === 8) {
        if (t = e.data, t === "$" || t === "$!" || t === "$?" || t === "$~" || t === "&" || t === "F!" || t === "F")
          break;
        if (t === "/$" || t === "/&") return null;
      }
    }
    return e;
  }
  var Eu = null;
  function cp(e) {
    e = e.nextSibling;
    for (var t = 0; e; ) {
      if (e.nodeType === 8) {
        var a = e.data;
        if (a === "/$" || a === "/&") {
          if (t === 0)
            return $a(e.nextSibling);
          t--;
        } else
          a !== "$" && a !== "$!" && a !== "$?" && a !== "$~" && a !== "&" || t++;
      }
      e = e.nextSibling;
    }
    return null;
  }
  function op(e) {
    e = e.previousSibling;
    for (var t = 0; e; ) {
      if (e.nodeType === 8) {
        var a = e.data;
        if (a === "$" || a === "$!" || a === "$?" || a === "$~" || a === "&") {
          if (t === 0) return e;
          t--;
        } else a !== "/$" && a !== "/&" || t++;
      }
      e = e.previousSibling;
    }
    return null;
  }
  function yx(e, t) {
    function a() {
      s = !0;
    }
    if (e.ownerDocument.activeElement === e) return !0;
    var s = !1;
    try {
      e.ownerDocument.addEventListener("focus", a, !0), (e.focus || HTMLElement.prototype.focus).call(e, t);
    } finally {
      e.ownerDocument.removeEventListener("focus", a, !0);
    }
    return s;
  }
  function gx(e) {
    Kh(function() {
      Kh(function(t) {
        return e(t);
      });
    });
  }
  function rp(e, t, a) {
    switch (t = ui(a), e) {
      case "html":
        if (e = t.documentElement, !e) throw Error(u(452));
        return e;
      case "head":
        if (e = t.head, !e) throw Error(u(453));
        return e;
      case "body":
        if (e = t.body, !e) throw Error(u(454));
        return e;
      default:
        throw Error(u(451));
    }
  }
  function up(e, t, a) {
    for (var s in a) {
      var n = a[s];
      a.hasOwnProperty(s) && n != null && gt(e, t, s, null, Iv, n);
    }
    a.dangerouslySetInnerHTML != null && (e.textContent = ""), e.onclick === Ja && (e.onclick = null), qi(e);
  }
  function Au(e) {
    for (var t = e.attributes; t.length; )
      e.removeAttributeNode(t[0]);
    qi(e);
  }
  var Ya = /* @__PURE__ */ new Map(), dp = /* @__PURE__ */ new Set();
  function di(e) {
    if (typeof e.getRootNode == "function") {
      var t = e.getRootNode();
      if (t.nodeType === 9 || t.nodeType === 11) return t;
    }
    return e.nodeType === 9 ? e : e.ownerDocument;
  }
  var Nl = we.d;
  we.d = {
    f: vx,
    r: xx,
    D: wx,
    C: jx,
    L: bx,
    m: Nx,
    X: Cx,
    S: Sx,
    M: kx
  };
  function vx() {
    var e = Nl.f(), t = Hc();
    return e || t;
  }
  function xx(e) {
    var t = Ms(e);
    t !== null && t.tag === 5 && t.type === "form" ? mm(t) : Nl.r(e);
  }
  var mn = typeof document > "u" ? null : document;
  function fp(e, t, a) {
    var s = mn;
    if (s && typeof t == "string" && t) {
      var n = Da(t);
      n = 'link[rel="' + e + '"][href="' + n + '"]', typeof a == "string" && (n += '[crossorigin="' + a + '"]'), dp.has(n) || (dp.add(n), e = { rel: e, crossOrigin: a, href: t }, s.querySelector(n) === null && (t = s.createElement("link"), aa(t, "link", e), Xt(t), s.head.appendChild(t)));
    }
  }
  function wx(e) {
    Nl.D(e), fp("dns-prefetch", e, null);
  }
  function jx(e, t) {
    Nl.C(e, t), fp("preconnect", e, t);
  }
  function bx(e, t, a) {
    Nl.L(e, t, a);
    var s = mn;
    if (s && e && t) {
      var n = 'link[rel="preload"][as="' + Da(t) + '"]';
      t === "image" && a && a.imageSrcSet ? (n += '[imagesrcset="' + Da(
        a.imageSrcSet
      ) + '"]', typeof a.imageSizes == "string" && (n += '[imagesizes="' + Da(
        a.imageSizes
      ) + '"]')) : n += '[href="' + Da(e) + '"]';
      var i = n;
      switch (t) {
        case "style":
          i = hn(e);
          break;
        case "script":
          i = pn(e);
      }
      if (!(Ya.has(i) || (e = _(
        {
          rel: "preload",
          href: t === "image" && a && a.imageSrcSet ? void 0 : e,
          as: t
        },
        a
      ), Ya.set(i, e), s.querySelector(n) !== null || t === "style" && s.querySelector(fi(i)) || t === "script" && s.querySelector(mi(i))))) {
        var o = s.createElement("link");
        aa(o, "link", e), t === "style" && (o[Ui] = !0, o.onload = o.onerror = function() {
          Sd(o);
        }), Xt(o), s.head.appendChild(o);
      }
    }
  }
  function Nx(e, t) {
    Nl.m(e, t);
    var a = mn;
    if (a && e) {
      var s = t && typeof t.as == "string" ? t.as : "script", n = 'link[rel="modulepreload"][as="' + Da(s) + '"][href="' + Da(e) + '"]', i = n;
      switch (s) {
        case "audioworklet":
        case "paintworklet":
        case "serviceworker":
        case "sharedworker":
        case "worker":
        case "script":
          i = pn(e);
      }
      if (!Ya.has(i) && (e = _({ rel: "modulepreload", href: e }, t), Ya.set(i, e), a.querySelector(n) === null)) {
        switch (s) {
          case "audioworklet":
          case "paintworklet":
          case "serviceworker":
          case "sharedworker":
          case "worker":
          case "script":
            if (a.querySelector(mi(i)))
              return;
        }
        s = a.createElement("link"), aa(s, "link", e), Xt(s), a.head.appendChild(s);
      }
    }
  }
  function Sx(e, t, a) {
    Nl.S(e, t, a);
    var s = mn;
    if (s && e) {
      var n = Es(s).hoistableStyles, i = hn(e);
      t = t || "default";
      var o = n.get(i);
      if (!o) {
        var m = { loading: 0, preload: null };
        if (o = s.querySelector(
          fi(i)
        ))
          m.loading = 5;
        else {
          e = _(
            { rel: "stylesheet", href: e, "data-precedence": t },
            a
          ), (a = Ya.get(i)) && Ou(e, a);
          var k = o = s.createElement("link");
          Xt(k), aa(k, "link", e), k._p = new Promise(function(K, se) {
            k.onload = K, k.onerror = se;
          }), k.addEventListener("load", function() {
            m.loading |= 1;
          }), k.addEventListener("error", function() {
            m.loading |= 2;
          }), m.loading |= 4, Xc(o, t, s);
        }
        o = {
          type: "stylesheet",
          instance: o,
          count: 1,
          state: m
        }, n.set(i, o);
      }
    }
  }
  function Cx(e, t) {
    Nl.X(e, t);
    var a = mn;
    if (a && e) {
      var s = Es(a).hoistableScripts, n = pn(e), i = s.get(n);
      i || (i = a.querySelector(mi(n)), i || (e = _({ src: e, async: !0 }, t), (t = Ya.get(n)) && Du(e, t), i = a.createElement("script"), Xt(i), aa(i, "link", e), a.head.appendChild(i)), i = {
        type: "script",
        instance: i,
        count: 1,
        state: null
      }, s.set(n, i));
    }
  }
  function kx(e, t) {
    Nl.M(e, t);
    var a = mn;
    if (a && e) {
      var s = Es(a).hoistableScripts, n = pn(e), i = s.get(n);
      i || (i = a.querySelector(mi(n)), i || (e = _({ src: e, async: !0, type: "module" }, t), (t = Ya.get(n)) && Du(e, t), i = a.createElement("script"), Xt(i), aa(i, "link", e), a.head.appendChild(i)), i = {
        type: "script",
        instance: i,
        count: 1,
        state: null
      }, s.set(n, i));
    }
  }
  function mp(e, t, a, s) {
    var n = (n = kt.current) ? di(n) : null;
    if (!n) throw Error(u(446));
    switch (e) {
      case "meta":
      case "title":
        return null;
      case "style":
        return typeof a.precedence == "string" && typeof a.href == "string" ? (a = hn(a.href), t = Es(
          n
        ).hoistableStyles, s = t.get(a), s || (s = {
          type: "style",
          instance: null,
          count: 0,
          state: null
        }, t.set(a, s)), s) : { type: "void", instance: null, count: 0, state: null };
      case "link":
        if (a.rel === "stylesheet" && typeof a.href == "string" && typeof a.precedence == "string") {
          e = hn(a.href);
          var i = Es(
            n
          ).hoistableStyles, o = i.get(e);
          if (o || (n = n.ownerDocument || n, o = {
            type: "stylesheet",
            instance: null,
            count: 0,
            state: { loading: 0, preload: null }
          }, i.set(e, o), (i = n.querySelector(
            fi(e)
          )) ? i._p || (o.instance = i, o.state.loading = 5) : (i = Ya.get(e), i || (i = {
            rel: "preload",
            as: "style",
            href: a.href,
            crossOrigin: a.crossOrigin,
            integrity: a.integrity,
            media: a.media,
            hrefLang: a.hrefLang,
            referrerPolicy: a.referrerPolicy
          }, Ya.set(e, i)), zx(
            n,
            e,
            i,
            o.state
          ))), t && s === null)
            throw Error(u(528, ""));
          return o;
        }
        if (t && s !== null)
          throw Error(u(529, ""));
        return null;
      case "script":
        return t = a.async, a = a.src, typeof a == "string" && t && typeof t != "function" && typeof t != "symbol" ? (a = pn(a), t = Es(
          n
        ).hoistableScripts, s = t.get(a), s || (s = {
          type: "script",
          instance: null,
          count: 0,
          state: null
        }, t.set(a, s)), s) : { type: "void", instance: null, count: 0, state: null };
      default:
        throw Error(u(444, e));
    }
  }
  function hn(e) {
    return 'href="' + Da(e) + '"';
  }
  function fi(e) {
    return 'link[rel="stylesheet"][' + e + "]";
  }
  function hp(e) {
    return _({}, e, {
      "data-precedence": e.precedence,
      precedence: null
    });
  }
  function zx(e, t, a, s) {
    if (t = e.querySelector(
      'link[rel="preload"][as="style"][' + t + "]"
    )) {
      if (t[Ui] !== !0) {
        s.loading = 1;
        return;
      }
    } else
      t = e.createElement("link"), t[Ui] = !0, t.onload = t.onerror = Sd.bind(null, t), aa(t, "link", a), Xt(t), e.head.appendChild(t);
    s.preload = t, t.addEventListener("load", function() {
      return s.loading |= 1;
    }), t.addEventListener("error", function() {
      return s.loading |= 2;
    });
  }
  function pn(e) {
    return '[src="' + Da(e) + '"]';
  }
  function mi(e) {
    return "script[async]" + e;
  }
  function pp(e, t, a) {
    if (t.count++, t.instance === null)
      switch (t.type) {
        case "style":
          var s = e.querySelector(
            'style[data-href~="' + Da(a.href) + '"]'
          );
          if (s)
            return t.instance = s, Xt(s), s;
          var n = _({}, a, {
            "data-href": a.href,
            "data-precedence": a.precedence,
            href: null,
            precedence: null
          });
          return s = (e.ownerDocument || e).createElement(
            "style"
          ), Xt(s), aa(s, "style", n), Xc(s, a.precedence, e), t.instance = s;
        case "stylesheet":
          n = hn(a.href);
          var i = e.querySelector(
            fi(n)
          );
          if (i)
            return t.state.loading |= 4, t.instance = i, Xt(i), i;
          s = hp(a), (n = Ya.get(n)) && Ou(s, n), i = (e.ownerDocument || e).createElement("link"), Xt(i);
          var o = i;
          return o._p = new Promise(function(m, k) {
            o.onload = m, o.onerror = k;
          }), aa(i, "link", s), t.state.loading |= 4, Xc(i, a.precedence, e), t.instance = i;
        case "script":
          return i = pn(a.src), (n = e.querySelector(
            mi(i)
          )) ? (t.instance = n, Xt(n), n) : (s = a, (n = Ya.get(i)) && (s = _({}, a), Du(s, n)), e = e.ownerDocument || e, n = e.createElement("script"), Xt(n), aa(n, "link", s), e.head.appendChild(n), t.instance = n);
        case "void":
          return null;
        default:
          throw Error(u(443, t.type));
      }
    else
      t.type === "stylesheet" && (t.state.loading & 4) === 0 && (s = t.instance, t.state.loading |= 4, Xc(s, a.precedence, e));
    return t.instance;
  }
  function Xc(e, t, a) {
    for (var s = a.querySelectorAll(
      'link[rel="stylesheet"][data-precedence],style[data-precedence]'
    ), n = s.length ? s[s.length - 1] : null, i = n, o = 0; o < s.length; o++) {
      var m = s[o];
      if (m.dataset.precedence === t) i = m;
      else if (i !== n) break;
    }
    i ? i.parentNode.insertBefore(e, i.nextSibling) : (t = a.nodeType === 9 ? a.head : a, t.insertBefore(e, t.firstChild));
  }
  function Ou(e, t) {
    e.crossOrigin == null && (e.crossOrigin = t.crossOrigin), e.referrerPolicy == null && (e.referrerPolicy = t.referrerPolicy), e.title == null && (e.title = t.title);
  }
  function Du(e, t) {
    e.crossOrigin == null && (e.crossOrigin = t.crossOrigin), e.referrerPolicy == null && (e.referrerPolicy = t.referrerPolicy), e.integrity == null && (e.integrity = t.integrity);
  }
  var Kc = null;
  function yp(e, t, a) {
    if (Kc === null) {
      var s = /* @__PURE__ */ new Map(), n = Kc = /* @__PURE__ */ new Map();
      n.set(a, s);
    } else
      n = Kc, s = n.get(a), s || (s = /* @__PURE__ */ new Map(), n.set(a, s));
    if (s.has(e)) return s;
    for (s.set(e, null), a = a.getElementsByTagName(e), n = 0; n < a.length; n++) {
      var i = a[n];
      if (!(i[_n] || i[Jt] || e === "link" && i.getAttribute("rel") === "stylesheet") && i.namespaceURI !== "http://www.w3.org/2000/svg") {
        var o = i.getAttribute(t) || "";
        o = e + o;
        var m = s.get(o);
        m ? m.push(i) : s.set(o, [i]);
      }
    }
    return s;
  }
  function Ru(e, t, a) {
    e = e.ownerDocument || e, e.head.insertBefore(
      a,
      t === "title" ? e.querySelector("head > title") : null
    );
  }
  function _x(e, t, a) {
    if (a === 1 || t.itemProp != null) return !1;
    switch (e) {
      case "meta":
      case "title":
        return !0;
      case "style":
        if (typeof t.precedence != "string" || typeof t.href != "string" || t.href === "")
          break;
        return !0;
      case "link":
        if (typeof t.rel != "string" || typeof t.href != "string" || t.href === "" || t.onLoad || t.onError)
          break;
        switch (t.rel) {
          case "stylesheet":
            return e = t.disabled, typeof t.precedence == "string" && e == null;
          default:
            return !0;
        }
      case "script":
        if (t.async && typeof t.async != "function" && typeof t.async != "symbol" && !t.onLoad && !t.onError && t.src && typeof t.src == "string")
          return !0;
    }
    return !1;
  }
  function gp(e, t) {
    return e === "img" && t.src != null && t.src !== "" && t.onLoad == null && t.loading !== "lazy";
  }
  function vp(e) {
    return !(e.type === "stylesheet" && (e.state.loading & 3) === 0);
  }
  function xp(e) {
    return (e.width || 100) * (e.height || 100) * (typeof devicePixelRatio == "number" ? devicePixelRatio : 1) * 0.25;
  }
  function wp(e, t) {
    typeof t.decode == "function" && (e.imgCount++, t.complete || (e.imgBytes += xp(t), e.suspenseyImages.push(t)), e = Ex.bind(e), t.decode().then(e, e));
  }
  function Tx(e, t, a, s) {
    if (a.type === "stylesheet" && (typeof s.media != "string" || matchMedia(s.media).matches !== !1) && (a.state.loading & 4) === 0) {
      if (a.instance === null) {
        var n = hn(s.href), i = t.querySelector(
          fi(n)
        );
        if (i) {
          t = i._p, t !== null && typeof t == "object" && typeof t.then == "function" && (e.count++, e = hi.bind(e), t.then(e, e)), a.state.loading |= 4, a.instance = i, Xt(i);
          return;
        }
        i = t.ownerDocument || t, s = hp(s), (n = Ya.get(n)) && Ou(s, n), i = i.createElement("link"), Xt(i);
        var o = i;
        o._p = new Promise(function(m, k) {
          o.onload = m, o.onerror = k;
        }), aa(i, "link", s), a.instance = i;
      }
      e.stylesheets === null && (e.stylesheets = /* @__PURE__ */ new Map()), e.stylesheets.set(a, t), (t = a.state.preload) && (a.state.loading & 3) === 0 && (e.count++, a = hi.bind(e), t.addEventListener("load", a), t.addEventListener("error", a));
    }
  }
  var Zc = 0;
  function Mx(e, t) {
    return e.stylesheets && e.count === 0 && Jc(e, e.stylesheets), 0 < e.count || 0 < e.imgCount ? function(a) {
      var s = setTimeout(function() {
        if (e.stylesheets && Jc(e, e.stylesheets), e.unsuspend) {
          var i = e.unsuspend;
          e.unsuspend = null, i();
        }
      }, 6e4 + t);
      0 < e.imgBytes && Zc === 0 && (Zc = 62500 * Kv());
      var n = setTimeout(
        function() {
          if (e.waitingForImages = !1, e.count === 0 && (e.stylesheets && Jc(e, e.stylesheets), e.unsuspend)) {
            var i = e.unsuspend;
            e.unsuspend = null, i();
          }
        },
        (e.imgBytes > Zc ? 50 : 800) + t
      );
      return e.unsuspend = a, function() {
        e.unsuspend = null, clearTimeout(s), clearTimeout(n);
      };
    } : null;
  }
  function jp(e) {
    if (e.count === 0 && (e.imgCount === 0 || !e.waitingForImages)) {
      if (e.stylesheets) Jc(e, e.stylesheets);
      else if (e.unsuspend) {
        var t = e.unsuspend;
        e.unsuspend = null, t();
      }
    }
  }
  function hi() {
    this.count--, jp(this);
  }
  function Ex() {
    this.imgCount--, jp(this);
  }
  var Wc = null;
  function Jc(e, t) {
    e.stylesheets = null, e.unsuspend !== null && (e.count++, Wc = /* @__PURE__ */ new Map(), t.forEach(Ax, e), Wc = null, hi.call(e));
  }
  function Ax(e, t) {
    if (!(t.state.loading & 4)) {
      var a = Wc.get(e);
      if (a) var s = a.get(null);
      else {
        a = /* @__PURE__ */ new Map(), Wc.set(e, a);
        for (var n = e.querySelectorAll(
          "link[data-precedence],style[data-precedence]"
        ), i = 0; i < n.length; i++) {
          var o = n[i];
          (o.nodeName === "LINK" || o.getAttribute("media") !== "not all") && (a.set(o.dataset.precedence, o), s = o);
        }
        s && a.set(null, s);
      }
      n = t.instance, o = n.getAttribute("data-precedence"), i = a.get(o) || s, i === s && a.set(null, n), a.set(o, n), this.count++, s = hi.bind(this), n.addEventListener("load", s), n.addEventListener("error", s), i ? i.parentNode.insertBefore(n, i.nextSibling) : (e = e.nodeType === 9 ? e.head : e, e.insertBefore(n, e.firstChild)), t.state.loading |= 4;
    }
  }
  var yn = {
    $$typeof: Y,
    Provider: null,
    Consumer: null,
    _currentValue: Qe,
    _currentValue2: Qe,
    _threadCount: 0
  };
  function Ox(e, t, a, s, n, i, o, m, k) {
    this.tag = 1, this.containerInfo = e, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = -1, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = zn(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = zn(0), this.hiddenUpdates = zn(null), this.identifierPrefix = s, this.onUncaughtError = n, this.onCaughtError = i, this.onRecoverableError = o, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = k, this.transitionTypes = null, this.incompleteTransitions = /* @__PURE__ */ new Map();
  }
  function bp(e, t, a, s, n, i, o, m, k, K, se, ye) {
    return e = new Ox(
      e,
      t,
      a,
      o,
      k,
      K,
      se,
      ye,
      m
    ), t = 1, i === !0 && (t |= 24), i = pa(3, null, null, t), e.current = i, i.stateNode = e, t = Wo(), t.refCount++, e.pooledCache = t, t.refCount++, i.memoizedState = {
      element: s,
      isDehydrated: a,
      cache: t
    }, er(i), e;
  }
  function Np(e) {
    return e ? (e = $s, e) : $s;
  }
  function Sp(e, t, a, s, n, i) {
    n = Np(n), s.context === null ? s.context = n : s.pendingContext = n, s = Rl(t), s.payload = { element: a }, i = i === void 0 ? null : i, i !== null && (s.callback = i), a = Ul(e, s, t), a !== null && (xa(a, e, t), Vn(a, e, t));
  }
  function Cp(e, t) {
    if (e = e.memoizedState, e !== null && e.dehydrated !== null) {
      var a = e.retryLane;
      e.retryLane = a !== 0 && a < t ? a : t;
    }
  }
  function Uu(e, t) {
    Cp(e, t), (e = e.alternate) && Cp(e, t);
  }
  function kp(e) {
    if (e.tag === 13 || e.tag === 31) {
      var t = cs(e, 67108864);
      t !== null && xa(t, e, 67108864), Uu(e, 67108864);
    }
  }
  function zp(e) {
    if (e.tag === 13 || e.tag === 31) {
      var t = Ta();
      t = wt(t);
      var a = cs(e, t);
      a !== null && xa(a, e, t), Uu(e, t);
    }
  }
  var gn = !0;
  function Dx(e, t, a, s) {
    var n = oe.T;
    oe.T = null;
    var i = we.p;
    try {
      we.p = 2, qu(e, t, a, s);
    } finally {
      we.p = i, oe.T = n;
    }
  }
  function Rx(e, t, a, s) {
    var n = oe.T;
    oe.T = null;
    var i = we.p;
    try {
      we.p = 8, qu(e, t, a, s);
    } finally {
      we.p = i, oe.T = n;
    }
  }
  function qu(e, t, a, s) {
    if (gn) {
      var n = Lu(s);
      if (n === null)
        vu(
          e,
          t,
          s,
          Fc,
          a
        ), Tp(e, s);
      else if (qx(
        n,
        e,
        t,
        a,
        s
      ))
        s.stopPropagation();
      else if (Tp(e, s), t & 4 && -1 < Ux.indexOf(e)) {
        for (; n !== null; ) {
          var i = Ms(n);
          if (i !== null)
            switch (i.tag) {
              case 3:
                if (i = i.stateNode, i.current.memoizedState.isDehydrated) {
                  var o = ht(i.pendingLanes);
                  if (o !== 0) {
                    var m = i;
                    for (m.pendingLanes |= 2, m.entangledLanes |= 2; o; ) {
                      var k = 1 << 31 - de(o);
                      m.entanglements[1] |= k, o &= ~k;
                    }
                    cl(i), (ft & 6) === 0 && (qc = lt() + 500, ci(0));
                  }
                }
                break;
              case 31:
              case 13:
                m = cs(i, 2), m !== null && xa(m, i, 2), Hc(), Uu(i, 2);
            }
          if (i = Lu(s), i === null && vu(
            e,
            t,
            s,
            Fc,
            a
          ), i === n) break;
          n = i;
        }
        n !== null && s.stopPropagation();
      } else
        vu(
          e,
          t,
          s,
          null,
          a
        );
    }
  }
  function Lu(e) {
    return e = No(e), Bu(e);
  }
  var Fc = null;
  function Bu(e) {
    if (Fc = null, e = ls(e), e !== null) {
      var t = y(e);
      if (t === null) e = null;
      else {
        var a = t.tag;
        if (a === 13) {
          if (e = U(t), e !== null) return e;
          e = null;
        } else if (a === 31) {
          if (e = M(t), e !== null) return e;
          e = null;
        } else if (a === 3) {
          if (t.stateNode.current.memoizedState.isDehydrated)
            return t.tag === 3 ? t.stateNode.containerInfo : null;
          e = null;
        } else t !== e && (e = null);
      }
    }
    return Fc = e, null;
  }
  function _p(e) {
    switch (e) {
      case "beforetoggle":
      case "cancel":
      case "click":
      case "close":
      case "contextmenu":
      case "copy":
      case "cut":
      case "auxclick":
      case "dblclick":
      case "dragend":
      case "dragstart":
      case "drop":
      case "focusin":
      case "focusout":
      case "input":
      case "invalid":
      case "keydown":
      case "keypress":
      case "keyup":
      case "mousedown":
      case "mouseup":
      case "paste":
      case "pause":
      case "play":
      case "pointercancel":
      case "pointerdown":
      case "pointerup":
      case "ratechange":
      case "reset":
      case "seeked":
      case "submit":
      case "toggle":
      case "touchcancel":
      case "touchend":
      case "touchstart":
      case "volumechange":
      case "change":
      case "selectionchange":
      case "textInput":
      case "compositionstart":
      case "compositionend":
      case "compositionupdate":
      case "beforeblur":
      case "afterblur":
      case "beforeinput":
      case "blur":
      case "fullscreenchange":
      case "fullscreenerror":
      case "focus":
      case "hashchange":
      case "popstate":
      case "select":
      case "selectstart":
        return 2;
      case "drag":
      case "dragenter":
      case "dragexit":
      case "dragleave":
      case "dragover":
      case "mousemove":
      case "mouseout":
      case "mouseover":
      case "pointermove":
      case "pointerout":
      case "pointerover":
      case "resize":
      case "scroll":
      case "touchmove":
      case "wheel":
      case "mouseenter":
      case "mouseleave":
      case "pointerenter":
      case "pointerleave":
        return 8;
      case "message":
        switch (Rt()) {
          case ia:
            return 2;
          case Et:
            return 8;
          case ca:
          case zt:
            return 32;
          case E:
            return 268435456;
          default:
            return 32;
        }
      default:
        return 32;
    }
  }
  var Hu = !1, Kl = null, Zl = null, Wl = null, pi = /* @__PURE__ */ new Map(), yi = /* @__PURE__ */ new Map(), Jl = [], Ux = "mousedown mouseup touchcancel touchend touchstart auxclick dblclick pointercancel pointerdown pointerup dragend dragstart drop compositionend compositionstart keydown keypress keyup input textInput copy cut paste click change contextmenu reset".split(
    " "
  );
  function Tp(e, t) {
    switch (e) {
      case "focusin":
      case "focusout":
        Kl = null;
        break;
      case "dragenter":
      case "dragleave":
        Zl = null;
        break;
      case "mouseover":
      case "mouseout":
        Wl = null;
        break;
      case "pointerover":
      case "pointerout":
        pi.delete(t.pointerId);
        break;
      case "gotpointercapture":
      case "lostpointercapture":
        yi.delete(t.pointerId);
    }
  }
  function gi(e, t, a, s, n, i) {
    return e === null || e.nativeEvent !== i ? (e = {
      blockedOn: t,
      domEventName: a,
      eventSystemFlags: s,
      nativeEvent: i,
      targetContainers: [n]
    }, t !== null && (t = Ms(t), t !== null && kp(t)), e) : (e.eventSystemFlags |= s, t = e.targetContainers, n !== null && t.indexOf(n) === -1 && t.push(n), e);
  }
  function qx(e, t, a, s, n) {
    switch (t) {
      case "focusin":
        return Kl = gi(
          Kl,
          e,
          t,
          a,
          s,
          n
        ), !0;
      case "dragenter":
        return Zl = gi(
          Zl,
          e,
          t,
          a,
          s,
          n
        ), !0;
      case "mouseover":
        return Wl = gi(
          Wl,
          e,
          t,
          a,
          s,
          n
        ), !0;
      case "pointerover":
        var i = n.pointerId;
        return pi.set(
          i,
          gi(
            pi.get(i) || null,
            e,
            t,
            a,
            s,
            n
          )
        ), !0;
      case "gotpointercapture":
        return i = n.pointerId, yi.set(
          i,
          gi(
            yi.get(i) || null,
            e,
            t,
            a,
            s,
            n
          )
        ), !0;
    }
    return !1;
  }
  function Mp(e) {
    var t = ls(e.target);
    if (t !== null) {
      var a = y(t);
      if (a !== null) {
        if (t = a.tag, t === 13) {
          if (t = U(a), t !== null) {
            e.blockedOn = t, jd(e.priority, function() {
              zp(a);
            });
            return;
          }
        } else if (t === 31) {
          if (t = M(a), t !== null) {
            e.blockedOn = t, jd(e.priority, function() {
              zp(a);
            });
            return;
          }
        } else if (t === 3 && a.stateNode.current.memoizedState.isDehydrated) {
          e.blockedOn = a.tag === 3 ? a.stateNode.containerInfo : null;
          return;
        }
      }
    }
    e.blockedOn = null;
  }
  function Pc(e) {
    if (e.blockedOn !== null) return !1;
    for (var t = e.targetContainers; 0 < t.length; ) {
      var a = Lu(e.nativeEvent);
      if (a === null) {
        a = e.nativeEvent;
        var s = new a.constructor(
          a.type,
          a
        );
        bo = s, a.target.dispatchEvent(s), bo = null;
      } else
        return t = Ms(a), t !== null && kp(t), e.blockedOn = a, !1;
      t.shift();
    }
    return !0;
  }
  function Ep(e, t, a) {
    Pc(e) && a.delete(t);
  }
  function Lx() {
    Hu = !1, Kl !== null && Pc(Kl) && (Kl = null), Zl !== null && Pc(Zl) && (Zl = null), Wl !== null && Pc(Wl) && (Wl = null), pi.forEach(Ep), yi.forEach(Ep);
  }
  function eo(e, t) {
    e.blockedOn === t && (e.blockedOn = null, Hu || (Hu = !0, c.unstable_scheduleCallback(
      c.unstable_NormalPriority,
      Lx
    )));
  }
  var to = null;
  function Ap(e) {
    to !== e && (to = e, c.unstable_scheduleCallback(
      c.unstable_NormalPriority,
      function() {
        to === e && (to = null);
        for (var t = 0; t < e.length; t += 3) {
          var a = e[t], s = e[t + 1], n = e[t + 2];
          if (typeof s != "function") {
            if (Bu(s || a) === null)
              continue;
            break;
          }
          var i = Ms(a);
          i !== null && (e.splice(t, 3), t -= 3, jr(
            i,
            {
              pending: !0,
              data: n,
              method: a.method,
              action: s
            },
            s,
            n
          ));
        }
      }
    ));
  }
  function vn(e) {
    function t(k) {
      return eo(k, e);
    }
    Kl !== null && eo(Kl, e), Zl !== null && eo(Zl, e), Wl !== null && eo(Wl, e), pi.forEach(t), yi.forEach(t);
    for (var a = 0; a < Jl.length; a++) {
      var s = Jl[a];
      s.blockedOn === e && (s.blockedOn = null);
    }
    for (; 0 < Jl.length && (a = Jl[0], a.blockedOn === null); )
      Mp(a), a.blockedOn === null && Jl.shift();
    if (a = (e.ownerDocument || e).$$reactFormReplay, a != null)
      for (s = 0; s < a.length; s += 3) {
        var n = a[s], i = a[s + 1], o = n[ha] || null;
        if (typeof i == "function")
          o || Ap(a);
        else if (o) {
          var m = null;
          if (i && i.hasAttribute("formAction")) {
            if (n = i, o = i[ha] || null)
              m = o.formAction;
            else if (Bu(n) !== null) continue;
          } else m = o.action;
          typeof m == "function" ? a[s + 1] = m : (a.splice(s, 3), s -= 3), Ap(a);
        }
      }
  }
  function Op() {
    function e(i) {
      i.canIntercept && i.info === "react-transition" && i.intercept({
        handler: function() {
          return new Promise(function(o) {
            return n = o;
          });
        },
        focusReset: "manual",
        scroll: "manual"
      });
    }
    function t() {
      n !== null && (n(), n = null), s || setTimeout(a, 20);
    }
    function a() {
      if (!s && !navigation.transition) {
        var i = navigation.currentEntry;
        i && i.url != null && navigation.navigate(i.url, {
          state: i.getState(),
          info: "react-transition",
          history: "replace"
        });
      }
    }
    if (typeof navigation == "object") {
      var s = !1, n = null;
      return navigation.addEventListener("navigate", e), navigation.addEventListener("navigatesuccess", t), navigation.addEventListener("navigateerror", t), setTimeout(a, 100), function() {
        s = !0, navigation.removeEventListener("navigate", e), navigation.removeEventListener("navigatesuccess", t), navigation.removeEventListener("navigateerror", t), n !== null && (n(), n = null);
      };
    }
  }
  function $u(e) {
    this._internalRoot = e;
  }
  ao.prototype.render = $u.prototype.render = function(e) {
    var t = this._internalRoot;
    if (t === null) throw Error(u(409));
    var a = t.current, s = Ta();
    Sp(a, s, e, t, null, null);
  }, ao.prototype.unmount = $u.prototype.unmount = function() {
    var e = this._internalRoot;
    if (e !== null) {
      this._internalRoot = null;
      var t = e.containerInfo;
      Sp(e.current, 2, null, e, null, null), Hc(), t[Ts] = null;
    }
  };
  function ao(e) {
    this._internalRoot = e;
  }
  ao.prototype.unstable_scheduleHydration = function(e) {
    if (e) {
      var t = as();
      e = { blockedOn: null, target: e, priority: t };
      for (var a = 0; a < Jl.length && t !== 0 && t < Jl[a].priority; a++) ;
      Jl.splice(a, 0, e), a === 0 && Mp(e);
    }
  };
  var Dp = r.version;
  if (Dp !== "19.3.1")
    throw Error(
      u(
        527,
        Dp,
        "19.3.1"
      )
    );
  we.findDOMNode = function(e) {
    var t = e._reactInternals;
    if (t === void 0)
      throw typeof e.render == "function" ? Error(u(188)) : (e = Object.keys(e).join(","), Error(u(268, e)));
    return e = b(t), e = e !== null ? N(e) : null, e = e === null ? null : e.stateNode, e;
  };
  var Bx = {
    bundleType: 0,
    version: "19.3.1",
    rendererPackageName: "react-dom",
    currentDispatcherRef: oe,
    reconcilerVersion: "19.3.1"
  };
  if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u") {
    var lo = __REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!lo.isDisabled && lo.supportsFiber)
      try {
        T = lo.inject(
          Bx
        ), re = lo;
      } catch {
      }
  }
  return vi.createRoot = function(e, t) {
    if (!p(e)) throw Error(u(299));
    var a = !1, s = "", n = Nm, i = Sm, o = Cm;
    return t != null && (t.unstable_strictMode === !0 && (a = !0), t.identifierPrefix !== void 0 && (s = t.identifierPrefix), t.onUncaughtError !== void 0 && (n = t.onUncaughtError), t.onCaughtError !== void 0 && (i = t.onCaughtError), t.onRecoverableError !== void 0 && (o = t.onRecoverableError)), t = bp(
      e,
      1,
      !1,
      null,
      null,
      a,
      s,
      null,
      n,
      i,
      o,
      Op
    ), e[Ts] = t.current, gu(e), new $u(t);
  }, vi.hydrateRoot = function(e, t, a) {
    if (!p(e)) throw Error(u(299));
    var s = !1, n = "", i = Nm, o = Sm, m = Cm, k = null;
    return a != null && (a.unstable_strictMode === !0 && (s = !0), a.identifierPrefix !== void 0 && (n = a.identifierPrefix), a.onUncaughtError !== void 0 && (i = a.onUncaughtError), a.onCaughtError !== void 0 && (o = a.onCaughtError), a.onRecoverableError !== void 0 && (m = a.onRecoverableError), a.formState !== void 0 && (k = a.formState)), t = bp(
      e,
      1,
      !0,
      t,
      a ?? null,
      s,
      n,
      k,
      i,
      o,
      m,
      Op
    ), t.context = Np(null), a = t.current, s = Ta(), s = wt(s), n = Rl(s), n.callback = null, Ul(a, n, s), a = s, t.current.lanes = a, ts(t, a), cl(t), e[Ts] = t.current, gu(e), new ao(t);
  }, vi.version = "19.3.1", vi;
}
var Yp;
function Xx() {
  if (Yp) return Gu.exports;
  Yp = 1;
  function c() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(c);
      } catch (r) {
        console.error(r);
      }
  }
  return c(), Gu.exports = Ix(), Gu.exports;
}
var Kx = Xx();
const Zx = f.createContext(null), so = ["孤独", "焦虑", "疲惫", "难过", "烦躁", "开心"], Ea = {
  episode: { label: "经历", desc: "发生过什么与当时的感觉", tone: "episode" },
  fact: { label: "事实", desc: "客观记录下的信息", tone: "fact" },
  thread: { label: "约定", desc: "说好要做或挂着的话头", tone: "thread" },
  person: { label: "人物", desc: "关于你的习惯、性格与喜好", tone: "person" },
  self: { label: "信念", desc: "她自己的想法与立场", tone: "self" },
  rule: { label: "规矩", desc: "她给自己定下的约定", tone: "rule" }
}, ad = {
  proactive: { label: "主动", tone: "accent" },
  gate: { label: "被拦", tone: "warn" },
  thought: { label: "念头", tone: "soft" },
  trigger: { label: "触发", tone: "info" },
  candidate: { label: "候选", tone: "soft" },
  review: { label: "复盘", tone: "violet" },
  followup: { label: "跟进", tone: "info" },
  intention: { label: "意图", tone: "accent" },
  action: { label: "动作", tone: "ok" },
  echo: { label: "回声", tone: "violet" },
  memory: { label: "记忆", tone: "ok" },
  silent: { label: "静默", tone: "muted" },
  musing: { label: "走神", tone: "violet" },
  recap: { label: "回顾", tone: "soft" },
  nightly: { label: "夜间整理", tone: "soft" },
  error: { label: "异常", tone: "danger" }
}, Xu = {
  subject: { label: "同主题", desc: "围绕同一主题展开的记忆" },
  thread: { label: "约定关联", desc: "指向同一个话头或约定" },
  person: { label: "人物关联", desc: "关联到同一人物档案" },
  evidence: { label: "依据引用", desc: "信念或结论的证据出处" },
  tag: { label: "同标签", desc: "共享特定关键词标签" },
  day: { label: "同日经历", desc: "同一天同一会话内的片段" }
};
function Ey(c) {
  if (!c) return "—";
  const r = new Date(c);
  if (!Number.isFinite(r.getTime())) return String(c);
  const d = (u) => String(u).padStart(2, "0");
  return `${r.getMonth() + 1}/${r.getDate()} ${d(r.getHours())}:${d(r.getMinutes())}`;
}
function Cl(c) {
  if (!c) return "未知日期";
  const r = new Date(c);
  if (!Number.isFinite(r.getTime())) return String(c).slice(0, 10) || "未知日期";
  const d = (u) => String(u).padStart(2, "0");
  return `${r.getFullYear()}-${d(r.getMonth() + 1)}-${d(r.getDate())}`;
}
function Wx(c) {
  if (!c) return "未知月份";
  const r = new Date(c);
  return Number.isFinite(r.getTime()) ? `${r.getFullYear()} 年 ${r.getMonth() + 1} 月` : "未知月份";
}
function zi(c) {
  if (!c) return "";
  const r = new Date(c);
  if (!Number.isFinite(r.getTime())) return "";
  const d = (u) => String(u).padStart(2, "0");
  return `${d(r.getHours())}:${d(r.getMinutes())}:${d(r.getSeconds())}`;
}
function Cn(c) {
  const r = c.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!r) return c;
  const d = /* @__PURE__ */ new Date(), u = Cl(d.toISOString()), p = new Date(d.getTime() - 864e5), y = Cl(p.toISOString()), U = new Date(Number(r[1]), Number(r[2]) - 1, Number(r[3])), M = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"], j = `${Number(r[2])} 月 ${Number(r[3])} 日 · ${M[U.getDay()]}`;
  return c === u ? `今天 · ${j}` : c === y ? `昨天 · ${j}` : Number(r[1]) !== d.getFullYear() ? `${r[1]} 年 ${j}` : j;
}
function Ci(c) {
  if (!c) return null;
  const r = String(c).trim();
  if (!r) return null;
  let d = Date.parse(r);
  if (!Number.isFinite(d)) {
    const u = r.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    u && (d = Date.parse(`${u[1]}-${u[2].padStart(2, "0")}-${u[3].padStart(2, "0")}`));
  }
  return Number.isFinite(d) ? Math.round((Date.now() - d) / 864e5) : null;
}
function ld(c) {
  const r = c.details?.userEmotion;
  return {
    label: r?.label ? String(r.label) : null,
    intensity: typeof r?.intensity == "number" ? r.intensity : 0,
    cause: r?.cause ? String(r.cause) : ""
  };
}
function Ay(c) {
  const r = {
    candidate: 3,
    gate: 3,
    proactive: 3,
    review: 2,
    thought: 1
  }, d = (p) => String(p.summary || p.text || "").replace(/^(丢弃|保留|暂缓|没开口|\[shadow\][^：]*)[：:]\s*/, "").trim(), u = [];
  for (const p of c) {
    const y = d(p), U = Date.parse(p.ts || p.at || "");
    if (!y || !Number.isFinite(U)) {
      u.push(p);
      continue;
    }
    const M = u.findIndex((j) => {
      const b = Date.parse(j.ts || j.at || "");
      return d(j) === y && Number.isFinite(b) && Math.abs(b - U) < 5e3;
    });
    M < 0 ? u.push(p) : (r[p.type] || 0) > (r[u[M].type] || 0) && (u[M] = p);
  }
  return u;
}
function Oy(c) {
  return !Number.isFinite(c) || c <= 0 ? "0 KB" : c < 1024 ? `${c} B` : c < 1024 * 1024 ? `${(c / 1024).toFixed(1)} KB` : `${(c / (1024 * 1024)).toFixed(2)} MB`;
}
function Dy(c) {
  const r = (c || "").trim();
  return r || "猫猫";
}
function qe(c) {
  return c instanceof Error && c.message ? c.message : String(c || "发生未知错误");
}
var Ku = { exports: {} }, xi = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Gp;
function Jx() {
  if (Gp) return xi;
  Gp = 1;
  var c = Symbol.for("react.transitional.element"), r = Symbol.for("react.fragment");
  function d(u, p, y) {
    var U = null;
    if (y !== void 0 && (U = "" + y), p.key !== void 0 && (U = "" + p.key), "key" in p) {
      y = {};
      for (var M in p)
        M !== "key" && (y[M] = p[M]);
    } else y = p;
    return p = y.ref, {
      $$typeof: c,
      type: u,
      key: U,
      ref: p !== void 0 ? p : null,
      props: y
    };
  }
  return xi.Fragment = r, xi.jsx = d, xi.jsxs = d, xi;
}
var Qp;
function Fx() {
  return Qp || (Qp = 1, Ku.exports = Jx()), Ku.exports;
}
var l = Fx();
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Px = (c) => c.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase(), e1 = (c) => c.replace(
  /^([A-Z])|[\s-_]+(\w)/g,
  (r, d, u) => u ? u.toUpperCase() : d.toLowerCase()
), Vp = (c) => {
  const r = e1(c);
  return r.charAt(0).toUpperCase() + r.slice(1);
}, Ry = (...c) => c.filter((r, d, u) => !!r && r.trim() !== "" && u.indexOf(r) === d).join(" ").trim(), t1 = (c) => {
  for (const r in c)
    if (r.startsWith("aria-") || r === "role" || r === "title")
      return !0;
};
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
var a1 = {
  xmlns: "http://www.w3.org/2000/svg",
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round"
};
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const l1 = f.forwardRef(
  ({
    color: c = "currentColor",
    size: r = 24,
    strokeWidth: d = 2,
    absoluteStrokeWidth: u,
    className: p = "",
    children: y,
    iconNode: U,
    ...M
  }, j) => f.createElement(
    "svg",
    {
      ref: j,
      ...a1,
      width: r,
      height: r,
      stroke: c,
      strokeWidth: u ? Number(d) * 24 / Number(r) : d,
      className: Ry("lucide", p),
      ...!y && !t1(M) && { "aria-hidden": "true" },
      ...M
    },
    [
      ...U.map(([b, N]) => f.createElement(b, N)),
      ...Array.isArray(y) ? y : [y]
    ]
  )
);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Ae = (c, r) => {
  const d = f.forwardRef(
    ({ className: u, ...p }, y) => f.createElement(l1, {
      ref: y,
      iconNode: r,
      className: Ry(
        `lucide-${Px(Vp(c))}`,
        `lucide-${c}`,
        u
      ),
      ...p
    })
  );
  return d.displayName = Vp(c), d;
};
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const s1 = [
  ["rect", { width: "20", height: "5", x: "2", y: "3", rx: "1", key: "1wp1u1" }],
  ["path", { d: "M4 8v11a2 2 0 0 0 2 2h2", key: "tvwodi" }],
  ["path", { d: "M20 8v11a2 2 0 0 1-2 2h-2", key: "1gkqxj" }],
  ["path", { d: "m9 15 3-3 3 3", key: "1pd0qc" }],
  ["path", { d: "M12 12v9", key: "192myk" }]
], n1 = Ae("archive-restore", s1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const i1 = [
  ["rect", { width: "20", height: "5", x: "2", y: "3", rx: "1", key: "1wp1u1" }],
  ["path", { d: "M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8", key: "1s80jp" }],
  ["path", { d: "M10 12h4", key: "a56b0p" }]
], c1 = Ae("archive", i1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const o1 = [
  ["path", { d: "M5 12h14", key: "1ays0h" }],
  ["path", { d: "m12 5 7 7-7 7", key: "xquz4c" }]
], no = Ae("arrow-right", o1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const r1 = [
  ["path", { d: "M10.268 21a2 2 0 0 0 3.464 0", key: "vwvbt9" }],
  [
    "path",
    {
      d: "M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326",
      key: "11g9vi"
    }
  ]
], u1 = Ae("bell", r1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const d1 = [
  ["rect", { width: "7", height: "7", x: "14", y: "3", rx: "1", key: "6d4xhi" }],
  [
    "path",
    {
      d: "M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3",
      key: "1fpvtg"
    }
  ]
], rd = Ae("blocks", d1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const f1 = [
  ["path", { d: "M12 7v14", key: "1akyts" }],
  [
    "path",
    {
      d: "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",
      key: "ruj8y"
    }
  ]
], po = Ae("book-open", f1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const m1 = [
  [
    "path",
    {
      d: "M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z",
      key: "l5xja"
    }
  ],
  [
    "path",
    {
      d: "M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z",
      key: "ep3f8r"
    }
  ],
  ["path", { d: "M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4", key: "1p4c4q" }],
  ["path", { d: "M17.599 6.5a3 3 0 0 0 .399-1.375", key: "tmeiqw" }],
  ["path", { d: "M6.003 5.125A3 3 0 0 0 6.401 6.5", key: "105sqy" }],
  ["path", { d: "M3.477 10.896a4 4 0 0 1 .585-.396", key: "ql3yin" }],
  ["path", { d: "M19.938 10.5a4 4 0 0 1 .585.396", key: "1qfode" }],
  ["path", { d: "M6 18a4 4 0 0 1-1.967-.516", key: "2e4loj" }],
  ["path", { d: "M19.967 17.484A4 4 0 0 1 18 18", key: "159ez6" }]
], ud = Ae("brain", m1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const h1 = [
  ["path", { d: "M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5", key: "1osxxc" }],
  ["path", { d: "M16 2v4", key: "4m81vk" }],
  ["path", { d: "M8 2v4", key: "1cmpym" }],
  ["path", { d: "M3 10h5", key: "r794hk" }],
  ["path", { d: "M17.5 17.5 16 16.3V14", key: "akvzfd" }],
  ["circle", { cx: "16", cy: "16", r: "6", key: "qoo3c4" }]
], dd = Ae("calendar-clock", h1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const p1 = [
  ["path", { d: "M8 2v4", key: "1cmpym" }],
  ["path", { d: "M16 2v4", key: "4m81vk" }],
  ["rect", { width: "18", height: "18", x: "3", y: "4", rx: "2", key: "1hopcy" }],
  ["path", { d: "M3 10h18", key: "8toen8" }],
  ["path", { d: "M8 14h.01", key: "6423bh" }],
  ["path", { d: "M12 14h.01", key: "1etili" }],
  ["path", { d: "M16 14h.01", key: "1gbofw" }],
  ["path", { d: "M8 18h.01", key: "lrp35t" }],
  ["path", { d: "M12 18h.01", key: "mhygvu" }],
  ["path", { d: "M16 18h.01", key: "kzsmim" }]
], bn = Ae("calendar-days", p1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const y1 = [
  ["path", { d: "M3 10h18V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7", key: "136lmk" }],
  ["path", { d: "M8 2v4", key: "1cmpym" }],
  ["path", { d: "M16 2v4", key: "4m81vk" }],
  [
    "path",
    {
      d: "M21.29 14.7a2.43 2.43 0 0 0-2.65-.52c-.3.12-.57.3-.8.53l-.34.34-.35-.34a2.43 2.43 0 0 0-2.65-.53c-.3.12-.56.3-.79.53-.95.94-1 2.53.2 3.74L17.5 22l3.6-3.55c1.2-1.21 1.14-2.8.19-3.74Z",
      key: "1t7hil"
    }
  ]
], _i = Ae("calendar-heart", y1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const g1 = [
  [
    "path",
    {
      d: "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z",
      key: "1tc9qg"
    }
  ],
  ["circle", { cx: "12", cy: "13", r: "3", key: "1vg3eu" }]
], Uy = Ae("camera", g1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const v1 = [["path", { d: "M20 6 9 17l-5-5", key: "1gmf2c" }]], fd = Ae("check", v1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const x1 = [["path", { d: "m6 9 6 6 6-6", key: "qrunsl" }]], Wa = Ae("chevron-down", x1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const w1 = [["path", { d: "m15 18-6-6 6-6", key: "1wnfg3" }]], qy = Ae("chevron-left", w1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const j1 = [["path", { d: "m9 18 6-6-6-6", key: "mthhwq" }]], Aa = Ae("chevron-right", j1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const b1 = [
  ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
  ["path", { d: "m9 12 2 2 4-4", key: "dzmm74" }]
], Ly = Ae("circle-check", b1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const N1 = [
  ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
  ["polyline", { points: "12 6 12 12 16 14", key: "68esgv" }]
], S1 = Ae("clock", N1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const C1 = [
  ["path", { d: "M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973", key: "1cez44" }],
  ["path", { d: "m13 12-3 5h4l-3 5", key: "1t22er" }]
], k1 = Ae("cloud-lightning", C1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const z1 = [
  ["path", { d: "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242", key: "1pljnt" }],
  ["path", { d: "M16 14v6", key: "1j4efv" }],
  ["path", { d: "M8 14v6", key: "17c4r9" }],
  ["path", { d: "M12 16v6", key: "c8a4gj" }]
], _1 = Ae("cloud-rain", z1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const T1 = [
  ["path", { d: "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242", key: "1pljnt" }],
  ["path", { d: "M8 15h.01", key: "a7atzg" }],
  ["path", { d: "M8 19h.01", key: "puxtts" }],
  ["path", { d: "M12 17h.01", key: "p32p05" }],
  ["path", { d: "M12 21h.01", key: "h35vbk" }],
  ["path", { d: "M16 15h.01", key: "rnfrdf" }],
  ["path", { d: "M16 19h.01", key: "1vcnzz" }]
], M1 = Ae("cloud-snow", T1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const E1 = [
  ["path", { d: "M12 2v2", key: "tus03m" }],
  ["path", { d: "m4.93 4.93 1.41 1.41", key: "149t6j" }],
  ["path", { d: "M20 12h2", key: "1q8mjw" }],
  ["path", { d: "m19.07 4.93-1.41 1.41", key: "1shlcs" }],
  ["path", { d: "M15.947 12.65a4 4 0 0 0-5.925-4.128", key: "dpwdj0" }],
  ["path", { d: "M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z", key: "s09mg5" }]
], A1 = Ae("cloud-sun", E1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const O1 = [
  ["path", { d: "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z", key: "p7xjir" }]
], By = Ae("cloud", O1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const D1 = [
  ["path", { d: "M12 20v2", key: "1lh1kg" }],
  ["path", { d: "M12 2v2", key: "tus03m" }],
  ["path", { d: "M17 20v2", key: "1rnc9c" }],
  ["path", { d: "M17 2v2", key: "11trls" }],
  ["path", { d: "M2 12h2", key: "1t8f8n" }],
  ["path", { d: "M2 17h2", key: "7oei6x" }],
  ["path", { d: "M2 7h2", key: "asdhe0" }],
  ["path", { d: "M20 12h2", key: "1q8mjw" }],
  ["path", { d: "M20 17h2", key: "1fpfkl" }],
  ["path", { d: "M20 7h2", key: "1o8tra" }],
  ["path", { d: "M7 20v2", key: "4gnj0m" }],
  ["path", { d: "M7 2v2", key: "1i4yhu" }],
  ["rect", { x: "4", y: "4", width: "16", height: "16", rx: "2", key: "1vbyd7" }],
  ["rect", { x: "8", y: "8", width: "8", height: "8", rx: "1", key: "z9xiuo" }]
], Hy = Ae("cpu", D1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const R1 = [
  ["path", { d: "M12 15V3", key: "m9g1x1" }],
  ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", key: "ih7n3h" }],
  ["path", { d: "m7 10 5 5 5-5", key: "brsn70" }]
], Ip = Ae("download", R1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const U1 = [
  [
    "path",
    {
      d: "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
      key: "ct8e1f"
    }
  ],
  ["path", { d: "M14.084 14.158a3 3 0 0 1-4.242-4.242", key: "151rxh" }],
  [
    "path",
    {
      d: "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
      key: "13bj9a"
    }
  ],
  ["path", { d: "m2 2 20 20", key: "1ooewy" }]
], sd = Ae("eye-off", U1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const q1 = [
  [
    "path",
    {
      d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
      key: "1nclc0"
    }
  ],
  ["circle", { cx: "12", cy: "12", r: "3", key: "1v7zrd" }]
], Nn = Ae("eye", q1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const L1 = [
  ["path", { d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z", key: "1rqfz7" }],
  ["path", { d: "M14 2v4a2 2 0 0 0 2 2h4", key: "tnqrlb" }],
  [
    "path",
    { d: "M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1", key: "1oajmo" }
  ],
  [
    "path",
    { d: "M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1", key: "mpwhp6" }
  ]
], B1 = Ae("file-json", L1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const H1 = [
  [
    "path",
    {
      d: "M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2",
      key: "18mbvz"
    }
  ],
  ["path", { d: "M6.453 15h11.094", key: "3shlmq" }],
  ["path", { d: "M8.5 2h7", key: "csnxdl" }]
], $1 = Ae("flask-conical", H1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Y1 = [
  [
    "path",
    {
      d: "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2",
      key: "usdka0"
    }
  ]
], md = Ae("folder-open", Y1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const G1 = [
  ["circle", { cx: "18", cy: "18", r: "3", key: "1xkwt0" }],
  ["circle", { cx: "6", cy: "6", r: "3", key: "1lh9wr" }],
  ["path", { d: "M6 21V9a9 9 0 0 0 9 9", key: "7kw0sc" }]
], Q1 = Ae("git-merge", G1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const V1 = [
  ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
  ["path", { d: "M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20", key: "13o1zl" }],
  ["path", { d: "M2 12h20", key: "9i4pu4" }]
], I1 = Ae("globe", V1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const X1 = [
  [
    "path",
    {
      d: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z",
      key: "c3ymky"
    }
  ]
], Mi = Ae("heart", X1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const K1 = [
  ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2", ry: "2", key: "1m3agn" }],
  ["circle", { cx: "9", cy: "9", r: "2", key: "af1f0g" }],
  ["path", { d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21", key: "1xmnt7" }]
], ki = Ae("image", K1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Z1 = [
  [
    "path",
    {
      d: "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z",
      key: "1s6t7t"
    }
  ],
  ["circle", { cx: "16.5", cy: "7.5", r: ".5", fill: "currentColor", key: "w0ekpg" }]
], $y = Ae("key-round", Z1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const W1 = [
  [
    "path",
    {
      d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z",
      key: "zw3jo"
    }
  ],
  [
    "path",
    {
      d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12",
      key: "1wduqc"
    }
  ],
  [
    "path",
    {
      d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17",
      key: "kqbvx6"
    }
  ]
], Yy = Ae("layers", W1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const J1 = [
  [
    "path",
    {
      d: "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0",
      key: "1r0f0z"
    }
  ],
  ["circle", { cx: "12", cy: "10", r: "3", key: "ilqhr7" }]
], F1 = Ae("map-pin", J1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const P1 = [
  ["path", { d: "M15 3h6v6", key: "1q9fwt" }],
  ["path", { d: "m21 3-7 7", key: "1l2asr" }],
  ["path", { d: "m3 21 7-7", key: "tjx5ai" }],
  ["path", { d: "M9 21H3v-6", key: "wtvkvv" }]
], e0 = Ae("maximize-2", P1);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const t0 = [
  ["path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z", key: "1lielz" }]
], a0 = Ae("message-square", t0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const l0 = [
  ["path", { d: "m14 10 7-7", key: "oa77jy" }],
  ["path", { d: "M20 10h-6V4", key: "mjg0md" }],
  ["path", { d: "m3 21 7-7", key: "tjx5ai" }],
  ["path", { d: "M4 14h6v6", key: "rmj7iw" }]
], s0 = Ae("minimize-2", l0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const n0 = [
  ["rect", { width: "20", height: "14", x: "2", y: "3", rx: "2", key: "48i651" }],
  ["line", { x1: "8", x2: "16", y1: "21", y2: "21", key: "1svkeh" }],
  ["line", { x1: "12", x2: "12", y1: "17", y2: "21", key: "vw1qmm" }]
], Gy = Ae("monitor", n0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const i0 = [
  ["path", { d: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z", key: "a7tn18" }]
], Qy = Ae("moon", i0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const c0 = [
  ["rect", { x: "16", y: "16", width: "6", height: "6", rx: "1", key: "4q2zg0" }],
  ["rect", { x: "2", y: "16", width: "6", height: "6", rx: "1", key: "8cvhb9" }],
  ["rect", { x: "9", y: "2", width: "6", height: "6", rx: "1", key: "1egb70" }],
  ["path", { d: "M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3", key: "1jsf9p" }],
  ["path", { d: "M12 12V8", key: "2874zd" }]
], o0 = Ae("network", c0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const r0 = [
  [
    "path",
    {
      d: "M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z",
      key: "1a0edw"
    }
  ],
  ["path", { d: "M12 22V12", key: "d0xqtd" }],
  ["polyline", { points: "3.29 7 12 12 20.71 7", key: "ousv84" }],
  ["path", { d: "m7.5 4.27 9 5.15", key: "1c824w" }]
], u0 = Ae("package", r0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const d0 = [
  ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2", key: "afitv7" }],
  ["path", { d: "M9 3v18", key: "fh3hqa" }],
  ["path", { d: "m16 15-3-3 3-3", key: "14y99z" }]
], f0 = Ae("panel-left-close", d0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const m0 = [
  ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2", key: "afitv7" }],
  ["path", { d: "M9 3v18", key: "fh3hqa" }],
  ["path", { d: "m14 9 3 3-3 3", key: "8010ee" }]
], h0 = Ae("panel-left-open", m0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const p0 = [
  ["path", { d: "M12 20h9", key: "t2du7b" }],
  [
    "path",
    {
      d: "M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z",
      key: "1ykcvy"
    }
  ]
], oo = Ae("pen-line", p0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const y0 = [
  [
    "path",
    {
      d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
      key: "1a8usu"
    }
  ],
  ["path", { d: "m15 5 4 4", key: "1mk7zo" }]
], Xp = Ae("pencil", y0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const g0 = [
  ["path", { d: "M12 17v5", key: "bb1du9" }],
  [
    "path",
    {
      d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z",
      key: "1nkz8b"
    }
  ]
], Kp = Ae("pin", g0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const v0 = [
  ["path", { d: "M12 22v-5", key: "1ega77" }],
  ["path", { d: "M9 8V2", key: "14iosj" }],
  ["path", { d: "M15 8V2", key: "18g5xt" }],
  ["path", { d: "M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z", key: "osxo6l" }]
], hd = Ae("plug", v0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const x0 = [
  ["path", { d: "M5 12h14", key: "1ays0h" }],
  ["path", { d: "M12 5v14", key: "s699le" }]
], qt = Ae("plus", x0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const w0 = [
  ["path", { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8", key: "v9h5vc" }],
  ["path", { d: "M21 3v5h-5", key: "1q7to0" }],
  ["path", { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16", key: "3uifl3" }],
  ["path", { d: "M8 16H3v5", key: "1cv678" }]
], Oa = Ae("refresh-cw", w0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const j0 = [
  ["path", { d: "m17 2 4 4-4 4", key: "nntrym" }],
  ["path", { d: "M3 11v-1a4 4 0 0 1 4-4h14", key: "84bu3i" }],
  ["path", { d: "m7 22-4-4 4-4", key: "1wqhfi" }],
  ["path", { d: "M21 13v1a4 4 0 0 1-4 4H3", key: "1rx37r" }]
], b0 = Ae("repeat", j0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const N0 = [
  ["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", key: "1357e3" }],
  ["path", { d: "M3 3v5h5", key: "1xhq8a" }]
], pd = Ae("rotate-ccw", N0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const S0 = [
  [
    "path",
    {
      d: "M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
      key: "1c8476"
    }
  ],
  ["path", { d: "M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7", key: "1ydtos" }],
  ["path", { d: "M7 3v4a1 1 0 0 0 1 1h7", key: "t51u73" }]
], wa = Ae("save", S0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const C0 = [
  ["circle", { cx: "6", cy: "6", r: "3", key: "1lh9wr" }],
  ["path", { d: "M8.12 8.12 12 12", key: "1alkpv" }],
  ["path", { d: "M20 4 8.12 15.88", key: "xgtan2" }],
  ["circle", { cx: "6", cy: "18", r: "3", key: "fqmcym" }],
  ["path", { d: "M14.8 14.8 20 20", key: "ptml3r" }]
], Zp = Ae("scissors", C0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const k0 = [
  ["path", { d: "m21 21-4.34-4.34", key: "14j7rj" }],
  ["circle", { cx: "11", cy: "11", r: "8", key: "4ej97u" }]
], Sl = Ae("search", k0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const z0 = [
  [
    "path",
    {
      d: "M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z",
      key: "1ffxy3"
    }
  ],
  ["path", { d: "m21.854 2.147-10.94 10.939", key: "12cjpa" }]
], ol = Ae("send", z0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const _0 = [
  [
    "path",
    {
      d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
      key: "oel41y"
    }
  ],
  ["path", { d: "m9 12 2 2 4-4", key: "dzmm74" }]
], T0 = Ae("shield-check", _0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const M0 = [
  [
    "path",
    {
      d: "M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z",
      key: "1wgbhj"
    }
  ]
], yd = Ae("shirt", M0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const E0 = [
  ["line", { x1: "4", x2: "4", y1: "21", y2: "14", key: "1p332r" }],
  ["line", { x1: "4", x2: "4", y1: "10", y2: "3", key: "gb41h5" }],
  ["line", { x1: "12", x2: "12", y1: "21", y2: "12", key: "hf2csr" }],
  ["line", { x1: "12", x2: "12", y1: "8", y2: "3", key: "1kfi7u" }],
  ["line", { x1: "20", x2: "20", y1: "21", y2: "16", key: "1lhrwl" }],
  ["line", { x1: "20", x2: "20", y1: "12", y2: "3", key: "16vvfq" }],
  ["line", { x1: "2", x2: "6", y1: "14", y2: "14", key: "1uebub" }],
  ["line", { x1: "10", x2: "14", y1: "8", y2: "8", key: "1yglbp" }],
  ["line", { x1: "18", x2: "22", y1: "16", y2: "16", key: "1jxqpz" }]
], Ei = Ae("sliders-vertical", E0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const A0 = [
  [
    "path",
    {
      d: "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z",
      key: "4pj2yx"
    }
  ],
  ["path", { d: "M20 3v4", key: "1olli1" }],
  ["path", { d: "M22 5h-4", key: "1gvqau" }],
  ["path", { d: "M4 17v2", key: "vumght" }],
  ["path", { d: "M5 18H3", key: "zchphs" }]
], ja = Ae("sparkles", A0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const O0 = [
  ["path", { d: "M21 10.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.5", key: "1uzm8b" }],
  ["path", { d: "m9 11 3 3L22 4", key: "1pflzl" }]
], D0 = Ae("square-check-big", O0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const R0 = [
  ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2", key: "afitv7" }]
], U0 = Ae("square", R0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const q0 = [
  [
    "path",
    {
      d: "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",
      key: "r04s7s"
    }
  ]
], L0 = Ae("star", q0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const B0 = [
  ["circle", { cx: "12", cy: "12", r: "4", key: "4exip2" }],
  ["path", { d: "M12 2v2", key: "tus03m" }],
  ["path", { d: "M12 20v2", key: "1lh1kg" }],
  ["path", { d: "m4.93 4.93 1.41 1.41", key: "149t6j" }],
  ["path", { d: "m17.66 17.66 1.41 1.41", key: "ptbguv" }],
  ["path", { d: "M2 12h2", key: "1t8f8n" }],
  ["path", { d: "M20 12h2", key: "1q8mjw" }],
  ["path", { d: "m6.34 17.66-1.41 1.41", key: "1m8zz5" }],
  ["path", { d: "m19.07 4.93-1.41 1.41", key: "1shlcs" }]
], kn = Ae("sun", B0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const H0 = [
  ["path", { d: "m15 5 6.3 6.3a2.4 2.4 0 0 1 0 3.4L17 19", key: "1cbfv1" }],
  [
    "path",
    {
      d: "M9.586 5.586A2 2 0 0 0 8.172 5H3a1 1 0 0 0-1 1v5.172a2 2 0 0 0 .586 1.414L8.29 18.29a2.426 2.426 0 0 0 3.42 0l3.58-3.58a2.426 2.426 0 0 0 0-3.42z",
      key: "135mg7"
    }
  ],
  ["circle", { cx: "6.5", cy: "9.5", r: ".5", fill: "currentColor", key: "5pm5xn" }]
], Vy = Ae("tags", H0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const $0 = [
  ["path", { d: "M3 6h18", key: "d0wm0j" }],
  ["path", { d: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6", key: "4alrt4" }],
  ["path", { d: "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2", key: "v07s0e" }],
  ["line", { x1: "10", x2: "10", y1: "11", y2: "17", key: "1uufr5" }],
  ["line", { x1: "14", x2: "14", y1: "11", y2: "17", key: "xtxkd" }]
], Gt = Ae("trash-2", $0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Y0 = [
  ["path", { d: "M9 14 4 9l5-5", key: "102s5s" }],
  ["path", { d: "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11", key: "f3b9sd" }]
], G0 = Ae("undo-2", Y0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Q0 = [
  ["path", { d: "M12 3v12", key: "1x0j5s" }],
  ["path", { d: "m17 8-5-5-5 5", key: "7q97r8" }],
  ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", key: "ih7n3h" }]
], Iy = Ae("upload", Q0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const V0 = [
  ["circle", { cx: "12", cy: "8", r: "5", key: "1hypcn" }],
  ["path", { d: "M20 21a8 8 0 0 0-16 0", key: "rfgkzh" }]
], I0 = Ae("user-round", V0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const X0 = [
  ["path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", key: "975kel" }],
  ["circle", { cx: "12", cy: "7", r: "4", key: "17ys0d" }]
], K0 = Ae("user", X0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Z0 = [
  [
    "path",
    {
      d: "m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72",
      key: "ul74o6"
    }
  ],
  ["path", { d: "m14 7 3 3", key: "1r5n42" }],
  ["path", { d: "M5 6v4", key: "ilb8ba" }],
  ["path", { d: "M19 14v4", key: "blhpug" }],
  ["path", { d: "M10 2v2", key: "7u0qdc" }],
  ["path", { d: "M7 8H3", key: "zfb6yr" }],
  ["path", { d: "M21 16h-4", key: "1cnmox" }],
  ["path", { d: "M11 3H9", key: "1obp7u" }]
], ro = Ae("wand-sparkles", Z0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const W0 = [
  ["path", { d: "M18 6 6 18", key: "1bl5f8" }],
  ["path", { d: "m6 6 12 12", key: "d8bk6v" }]
], uo = Ae("x", W0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const J0 = [
  [
    "path",
    {
      d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
      key: "cbrjhi"
    }
  ]
], F0 = Ae("wrench", J0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const P0 = [
  [
    "path",
    {
      d: "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z",
      key: "1xq2db"
    }
  ]
], gd = Ae("zap", P0);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const ew = [
  ["circle", { cx: "11", cy: "11", r: "8", key: "4ej97u" }],
  ["line", { x1: "21", x2: "16.65", y1: "21", y2: "16.65", key: "13gj7c" }],
  ["line", { x1: "11", x2: "11", y1: "8", y2: "14", key: "1vmskp" }],
  ["line", { x1: "8", x2: "14", y1: "11", y2: "11", key: "durymu" }]
], tw = Ae("zoom-in", ew);
/**
 * @license lucide-react v0.511.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const aw = [
  ["circle", { cx: "11", cy: "11", r: "8", key: "4ej97u" }],
  ["line", { x1: "21", x2: "16.65", y1: "21", y2: "16.65", key: "13gj7c" }],
  ["line", { x1: "8", x2: "14", y1: "11", y2: "11", key: "durymu" }]
], lw = Ae("zoom-out", aw), fo = "cw.themeMode";
function sw() {
  return typeof window > "u" || !window.matchMedia ? "light" : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function nw(c) {
  try {
    const r = c ? c.get(fo, "system") : window.localStorage.getItem(fo);
    if (r === "light" || r === "dark" || r === "system") return r;
  } catch {
  }
  return "system";
}
function Xy(c) {
  const [r, d] = f.useState(() => nw(c)), [u, p] = f.useState(sw);
  f.useEffect(() => {
    if (typeof window > "u" || !window.matchMedia) return;
    const j = window.matchMedia("(prefers-color-scheme: dark)"), b = (N) => {
      p(N.matches ? "dark" : "light");
    };
    return j.addEventListener("change", b), () => j.removeEventListener("change", b);
  }, []);
  const y = (j) => {
    d(j);
    try {
      c ? c.set(fo, j) : window.localStorage.setItem(fo, j);
    } catch {
    }
  };
  return { mode: r, resolved: r === "system" ? u : r, setMode: y, cycleMode: () => {
    const j = ["system", "light", "dark"], b = j[(j.indexOf(r) + 1) % j.length];
    y(b);
  } };
}
const wi = [
  {
    id: "quick",
    name: "常用开关",
    icon: ja,
    keys: ["displayName", "lifeEngineEnabled", "idleActivitiesEnabled", "proactiveEnabled", "memoryEnabled"]
  },
  {
    id: "life",
    name: "生活与联系",
    icon: kn,
    keys: ["displayName", "lifeEngineEnabled", "lifePlanTime", "lifeReminderPreset", "lifeFreeSlots", "proactiveEnabled"],
    more: [
      "lifeSegmentNotifyMode",
      "lifeFreeBusyCall",
      "lifeJournalReminderEnabled",
      "lifeJournalReminderTime",
      "lifeJournalReminderPrompt",
      "lifeJournalMaxChars",
      "lifeJournalContextChars",
      "idleActivitiesEnabled",
      "proactiveDailyCap",
      "quietStart",
      "quietEnd",
      "styleNote",
      "agendaEnabled",
      "sleepStart",
      "sleepEnd",
      "energyDecayPerHour",
      "proactiveDecision",
      "proactiveClinginess",
      "idleGateMin",
      "weatherEnabled",
      "weatherCity",
      "holidayEnabled"
    ]
  },
  {
    id: "builtins",
    name: "内置能力",
    icon: rd,
    keys: ["builtinWardrobeEnabled", "builtinImggenEnabled"],
    more: [
      "wardrobeListIncludeTags",
      "wardrobeListIncludeSeasonsOccasions",
      "wardrobeListIncludeDesc",
      "wardrobeListLimit"
    ]
  },
  {
    id: "memory",
    name: "记忆系统",
    icon: ud,
    keys: ["memoryEnabled", "memoryCapture", "memoryAutoRecallEnabled", "memoryNotesInPrompt", "journalInPrompt"],
    more: [
      "selfBeliefsInPrompt",
      "recentMemoryInPrompt",
      "memorySnippetChars",
      "userModelInPrompt",
      "workingMemoryInPrompt",
      "emotionEchoEnabled",
      "memoryRetentionDays",
      "musingEnabled",
      "musingIdleHours",
      "musingDailyCap",
      "mergeEnabled",
      "mergeMode",
      "mergeSimilarity",
      "mindLogLevel",
      "gitmemWorkspace",
      "gitmemReadThrough"
    ]
  },
  {
    id: "media",
    name: "感知与联网",
    icon: I1,
    keys: ["screenEnabled", "webSearchEnabled"],
    more: [
      "screenProbeAfterMinutes",
      "screenProbeSalience",
      "screenProbeIdleLimitSeconds",
      "webSearchModel",
      "webSearchMaxSearches",
      "webSearchMaxTokens"
    ]
  },
  {
    id: "lab",
    name: "实验功能",
    icon: $1,
    keys: ["cognitionMode", "heartbeatEnabled"],
    more: [
      "cognitionIntervalMin",
      "cognitionContactMode",
      "heartbeatMinIdleMinutes",
      "heartbeatChancePercent"
    ]
  }
], iw = {
  off: "关闭",
  summary: "摘要",
  shadow: "只记录",
  act: "允许行动",
  hold: "只保留意图",
  send: "允许联系",
  quiet: "安静",
  daily: "日常",
  lively: "活跃",
  flush: "到点立刻唤醒",
  debounce: "搭车轻推"
}, Ky = /* @__PURE__ */ new Set(["quietStart", "quietEnd", "sleepStart", "sleepEnd", "lifePlanTime"]), cw = {
  system: "跟随系统",
  light: "浅色",
  dark: "深色"
};
function Wp(c, r) {
  const d = c.schema;
  if (d.type === "integer" || d.type === "number") {
    if (typeof r != "number" || !Number.isFinite(r)) return "请输入有效数字";
    if (d.type === "integer" && !Number.isInteger(r)) return "请输入整数";
    if (d.minimum !== void 0 && r < d.minimum) return `最小值为 ${d.minimum}`;
    if (d.maximum !== void 0 && r > d.maximum) return `最大值为 ${d.maximum}`;
    const u = d.multipleOf || d.step;
    if (u && Math.abs(r / u - Math.round(r / u)) > 1e-7)
      return `步长为 ${u}`;
  }
  return Ky.has(c.key) && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(r ?? "")) ? "请输入 HH:MM 格式时间" : "";
}
function ow({ ctx: c }) {
  const { mode: r, resolved: d, cycleMode: u } = Xy(c.memo), [p, y] = f.useState(/* @__PURE__ */ new Map()), [U, M] = f.useState(/* @__PURE__ */ new Map()), [j, b] = f.useState("quick"), [N, v] = f.useState(""), [S, H] = f.useState(!0), [A, x] = f.useState(!1), [g, w] = f.useState("正在读取配置…"), [Q, G] = f.useState(!1), O = f.useRef(null), P = f.useRef(U);
  P.current = U;
  const ae = f.useCallback(async () => {
    H(!0), G(!1), w("正在读取配置…");
    try {
      const J = await c.invoke("fields");
      if (c.signal.aborted) return;
      const Y = /* @__PURE__ */ new Map();
      for (const h of Array.isArray(J) ? J : [])
        Y.set(h.key, h);
      y(Y), w("当前设置已同步");
    } catch (J) {
      c.signal.aborted || (G(!0), w(`读取失败：${qe(J)}`));
    } finally {
      c.signal.aborted || H(!1);
    }
  }, [c]);
  f.useEffect(() => (ae(), () => {
    O.current !== null && window.clearTimeout(O.current);
  }), [ae]), f.useEffect(() => {
    if (!c.guardLeave) return;
    const J = c.guardLeave(() => P.current.size > 0 ? "还有未保存的配置修改，确定离开吗？" : null);
    return () => J.dispose();
  }, [c]);
  const _ = f.useCallback(
    async (J, Y) => {
      const h = Y ?? P.current;
      if (A || h.size === 0) return;
      const $ = /* @__PURE__ */ new Map();
      for (const [ce, W] of h.entries()) {
        const je = p.get(ce);
        if (!je) continue;
        const Ce = Wp(je, W);
        if (Ce) {
          G(!0), w(`${je.schema.title} · ${Ce}`);
          return;
        }
        const Se = $.get(je.group) ?? {};
        Se[je.path] = W, $.set(je.group, Se);
      }
      const R = Array.from($.entries()).map(([ce, W]) => ({ group: ce, values: W }));
      x(!0), G(!1), w(J ? "自动保存中…" : "正在保存修改…");
      try {
        if (await c.invoke("save", [R]), c.signal.aborted) return;
        y((ce) => {
          const W = new Map(ce);
          for (const [je, Ce] of h.entries()) {
            const Se = W.get(je);
            Se && W.set(je, { ...Se, value: Ce });
          }
          return W;
        }), M(/* @__PURE__ */ new Map()), G(!1), w("修改已保存"), await c.refresh?.();
      } catch (ce) {
        c.signal.aborted || (G(!0), w(`保存失败：${qe(ce)}`));
      } finally {
        c.signal.aborted || x(!1);
      }
    },
    [c, p, A]
  ), ee = (J, Y) => {
    const h = new Map(P.current);
    Object.is(Y, J.value) ? h.delete(J.key) : h.set(J.key, Y), M(h);
    const $ = Wp(J, Y);
    $ ? (G(!0), w(`${J.schema.title} · ${$}`)) : (G(!1), w(h.size > 0 ? `${h.size} 项待保存` : "当前设置已同步")), O.current !== null && window.clearTimeout(O.current), !$ && h.size > 0 && (O.current = window.setTimeout(() => {
      _(!0, h);
    }, 750));
  }, ge = f.useCallback(
    (J) => {
      const Y = [...J.keys, ...J.more ?? []];
      if (J.id === "lab") {
        const h = new Set(wi.flatMap(($) => [...$.keys, ...$.more ?? []]));
        for (const $ of p.keys())
          h.has($) || Y.push($);
      }
      return Y.filter((h) => p.has(h));
    },
    [p]
  ), xe = f.useMemo(
    () => wi.find((J) => J.id === j) ?? wi[0],
    [j]
  ), ze = f.useMemo(() => {
    const J = N.trim().toLowerCase();
    if (!J) return null;
    const Y = [];
    for (const h of wi.slice(1)) {
      const $ = ge(h).filter((R) => {
        const ce = p.get(R);
        return ce ? `${h.name} ${R} ${ce.schema.title} ${ce.schema.description || ""}`.toLowerCase().includes(J) : !1;
      });
      $.length > 0 && Y.push({ section: h, keys: $ });
    }
    return Y;
  }, [N, ge, p]), ne = (J) => {
    const Y = U.has(J.key) ? U.get(J.key) : J.value, h = J.schema, $ = `cw-set-${J.key}`, R = h.type === "number" || h.type === "integer", ce = U.has(J.key);
    return /* @__PURE__ */ l.jsxs("div", { className: "cw-setting-row", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-setting-copy", children: [
        /* @__PURE__ */ l.jsxs("label", { className: "cw-setting-label", htmlFor: $, children: [
          h.title,
          ce && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", style: { marginLeft: 8 }, children: "已修改" }),
          h["x-hot"] === !1 && /* @__PURE__ */ l.jsx("span", { className: "cw-pill", style: { marginLeft: 8 }, children: "需重启生效" })
        ] }),
        h.description && /* @__PURE__ */ l.jsx("div", { className: "cw-setting-desc", children: h.description })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-setting-control", children: [
        h.enum ? /* @__PURE__ */ l.jsx(
          "select",
          {
            id: $,
            value: String(Y ?? ""),
            onChange: (W) => ee(J, W.target.value),
            children: Array.from(new Set([...h.enum, Y].filter((W) => W != null))).map(
              (W) => /* @__PURE__ */ l.jsx("option", { value: String(W), children: iw[String(W)] || String(W) }, String(W))
            )
          }
        ) : h.type === "boolean" ? /* @__PURE__ */ l.jsx(
          "input",
          {
            id: $,
            type: "checkbox",
            role: "switch",
            className: "cw-switch",
            checked: Y === !0,
            onChange: (W) => ee(J, W.target.checked)
          }
        ) : J.key === "styleNote" ? /* @__PURE__ */ l.jsx(
          "textarea",
          {
            id: $,
            value: String(Y ?? ""),
            onChange: (W) => ee(J, W.target.value)
          }
        ) : /* @__PURE__ */ l.jsx(
          "input",
          {
            id: $,
            className: "cw-input",
            type: R ? "number" : Ky.has(J.key) ? "time" : "text",
            min: R ? h.minimum : void 0,
            max: R ? h.maximum : void 0,
            step: R ? h.multipleOf || h.step || (h.type === "integer" ? 1 : "any") : void 0,
            value: Y == null ? "" : String(Y),
            onChange: (W) => {
              R ? ee(J, W.target.value === "" ? NaN : W.target.valueAsNumber) : ee(J, W.target.value);
            }
          }
        ),
        h["x-suffix"] && /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)", whiteSpace: "nowrap" }, children: h["x-suffix"] }),
        h["x-path"] && c.pickPath && /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-sm",
            onClick: async () => {
              try {
                const W = await c.pickPath?.({
                  ...h["x-path"],
                  title: h.title,
                  currentPath: String(Y || "") || void 0
                });
                W && !c.signal.aborted && ee(J, W);
              } catch (W) {
                G(!0), w(qe(W));
              }
            },
            children: [
              /* @__PURE__ */ l.jsx(md, { size: 13 }),
              " 浏览"
            ]
          }
        )
      ] })
    ] }, J.key);
  }, le = r === "system" ? Gy : r === "dark" ? Qy : kn;
  return /* @__PURE__ */ l.jsx("div", { className: "cw-root", "data-theme": d, children: /* @__PURE__ */ l.jsxs("div", { className: "cw-settings-shell", children: [
    /* @__PURE__ */ l.jsx("nav", { className: "cw-settings-nav", "aria-label": "设置分组", children: wi.map((J) => {
      const Y = J.icon, h = !N.trim() && xe.id === J.id;
      return /* @__PURE__ */ l.jsxs(
        "button",
        {
          type: "button",
          className: `cw-nav-item${h ? " is-active" : ""}`,
          onClick: () => {
            b(J.id), v("");
          },
          children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-nav-icon", children: /* @__PURE__ */ l.jsx(Y, { size: 16 }) }),
            /* @__PURE__ */ l.jsx("span", { className: "cw-nav-title", children: J.name })
          ]
        },
        J.id
      );
    }) }),
    /* @__PURE__ */ l.jsxs("div", { className: "cw-settings-main", children: [
      /* @__PURE__ */ l.jsxs("header", { className: "cw-settings-head", children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 10 }, children: [
          /* @__PURE__ */ l.jsx(Ei, { size: 18, style: { color: "var(--cw-accent)" } }),
          /* @__PURE__ */ l.jsx("h2", { className: "cw-page-title", children: "配置中心" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flex: "0 1 360px", width: "100%" }, children: [
          /* @__PURE__ */ l.jsxs("div", { className: "cw-search-wrap", style: { minWidth: 160 }, children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-search-icon", children: /* @__PURE__ */ l.jsx(Sl, { size: 14 }) }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "search",
                className: "cw-input has-icon",
                placeholder: "搜索设置项，如「免打扰」「记忆」「天气」…",
                value: N,
                onChange: (J) => v(J.target.value)
              }
            )
          ] }),
          /* @__PURE__ */ l.jsx(
            "button",
            {
              type: "button",
              className: "cw-icon-btn",
              title: `主题：${cw[r]}`,
              onClick: u,
              children: /* @__PURE__ */ l.jsx(le, { size: 14 })
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ l.jsx("div", { className: "cw-settings-body", children: S ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在读取配置项…" }) : ze !== null ? /* @__PURE__ */ l.jsx("div", { className: "cw-stack", children: ze.length === 0 ? /* @__PURE__ */ l.jsxs("div", { className: "cw-empty", children: [
        "没有找到与「",
        N.trim(),
        "」相关的设置项。"
      ] }) : ze.map(({ section: J, keys: Y }) => /* @__PURE__ */ l.jsxs("section", { className: "cw-stack-sm", children: [
        /* @__PURE__ */ l.jsx("h3", { className: "cw-section-title", children: J.name }),
        /* @__PURE__ */ l.jsx("div", { className: "cw-settings-list", children: Y.map((h) => {
          const $ = p.get(h);
          return $ ? ne($) : null;
        }) })
      ] }, J.id)) }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
        /* @__PURE__ */ l.jsxs("section", { className: "cw-stack-sm", children: [
          /* @__PURE__ */ l.jsx("h3", { className: "cw-section-title", children: xe.name }),
          /* @__PURE__ */ l.jsx("div", { className: "cw-settings-list", children: xe.keys.map((J) => {
            const Y = p.get(J);
            return Y ? ne(Y) : null;
          }) })
        ] }),
        (() => {
          const J = new Set(xe.keys), Y = ge(xe).filter((h) => !J.has(h));
          return Y.length === 0 ? null : /* @__PURE__ */ l.jsxs("section", { className: "cw-stack-sm", children: [
            /* @__PURE__ */ l.jsx("h3", { className: "cw-section-title", children: "更多细项" }),
            /* @__PURE__ */ l.jsx("div", { className: "cw-settings-list", children: Y.map((h) => {
              const $ = p.get(h);
              return $ ? ne($) : null;
            }) })
          ] });
        })()
      ] }) }),
      /* @__PURE__ */ l.jsxs("footer", { className: "cw-settings-foot", children: [
        /* @__PURE__ */ l.jsx(
          "span",
          {
            role: "status",
            style: {
              fontSize: 12.5,
              color: Q ? "var(--cw-rose)" : "var(--cw-ink-3)"
            },
            children: g
          }
        ),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8 }, children: [
          U.size > 0 && /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-sm",
              disabled: A,
              onClick: () => {
                M(/* @__PURE__ */ new Map()), G(!1), w("已撤销未保存修改");
              },
              children: [
                /* @__PURE__ */ l.jsx(pd, { size: 13 }),
                " 撤销修改"
              ]
            }
          ),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-primary is-sm",
              disabled: A || U.size === 0,
              onClick: () => void _(!1),
              children: [
                /* @__PURE__ */ l.jsx(wa, { size: 13 }),
                " 保存修改"
              ]
            }
          )
        ] })
      ] })
    ] })
  ] }) });
}
class rw extends f.Component {
  constructor() {
    super(...arguments), this.state = { error: null };
  }
  static getDerivedStateFromError(r) {
    return { error: r };
  }
  componentDidCatch(r, d) {
    console.error(`[朝暮温 WebUI] 模块「${this.props.moduleName}」渲染失败`, r, d);
  }
  componentDidUpdate(r) {
    r.moduleName !== this.props.moduleName && this.state.error && this.setState({ error: null });
  }
  render() {
    return this.state.error ? /* @__PURE__ */ l.jsxs("div", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsx("div", { className: "cw-banner is-error", children: /* @__PURE__ */ l.jsxs("span", { children: [
        "模块「",
        this.props.moduleName,
        "」出现异常：",
        this.state.error.message
      ] }) }),
      /* @__PURE__ */ l.jsx("div", { children: /* @__PURE__ */ l.jsx(
        "button",
        {
          type: "button",
          className: "cw-btn is-sm",
          onClick: () => this.setState({ error: null }),
          children: "重新加载该模块"
        }
      ) })
    ] }) : this.props.children;
  }
}
function Ga({
  title: c,
  icon: r,
  count: d,
  open: u,
  defaultOpen: p = !0,
  onToggle: y,
  actions: U,
  compact: M = !1,
  className: j = "",
  children: b
}) {
  const [N, v] = f.useState(p), S = u !== void 0 ? u : N, H = () => {
    const A = !S;
    u === void 0 && v(A), y?.(A);
  };
  return /* @__PURE__ */ l.jsxs("section", { className: `cw-fold${M ? " is-compact" : ""}${S ? " is-open" : ""}${j ? ` ${j}` : ""}`, children: [
    /* @__PURE__ */ l.jsxs("div", { className: "cw-fold-head", children: [
      /* @__PURE__ */ l.jsxs(
        "button",
        {
          type: "button",
          className: "cw-fold-trigger",
          "aria-expanded": S,
          onClick: H,
          children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-fold-chevron", children: S ? /* @__PURE__ */ l.jsx(Wa, { size: 14 }) : /* @__PURE__ */ l.jsx(Aa, { size: 14 }) }),
            r && /* @__PURE__ */ l.jsx("span", { className: "cw-fold-icon", children: r }),
            /* @__PURE__ */ l.jsx("span", { className: "cw-fold-title", children: c }),
            d !== void 0 && d !== "" && /* @__PURE__ */ l.jsx("span", { className: "cw-fold-count", children: d })
          ]
        }
      ),
      U && /* @__PURE__ */ l.jsx("div", { className: "cw-fold-actions", onClick: (A) => A.stopPropagation(), children: U })
    ] }),
    S && /* @__PURE__ */ l.jsx("div", { className: "cw-fold-body", children: b })
  ] });
}
function uw(c, r) {
  if (r <= 7)
    return Array.from({ length: r }, (y, U) => U + 1);
  const d = [1], u = Math.max(2, c - 1), p = Math.min(r - 1, c + 1);
  u > 2 && d.push("ellipsis");
  for (let y = u; y <= p; y += 1) d.push(y);
  return p < r - 1 && d.push("ellipsis"), d.push(r), d;
}
function Ai({
  page: c,
  pageSize: r,
  totalItems: d,
  unitLabel: u = "条",
  pageSizeOptions: p,
  onPageChange: y,
  onPageSizeChange: U
}) {
  const M = Math.max(1, Math.ceil(d / Math.max(1, r))), j = Math.max(1, Math.min(c, M));
  if (d === 0) return null;
  const b = uw(j, M);
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-pager", role: "navigation", "aria-label": "分页导航", children: [
    /* @__PURE__ */ l.jsxs("div", { className: "cw-pager-meta", children: [
      /* @__PURE__ */ l.jsxs("span", { children: [
        "共 ",
        /* @__PURE__ */ l.jsx("b", { children: d }),
        " ",
        u,
        " · 第 ",
        j,
        " / ",
        M,
        " 页"
      ] }),
      p && p.length > 1 && U && /* @__PURE__ */ l.jsxs("label", { className: "cw-pager-size", children: [
        "每页",
        /* @__PURE__ */ l.jsx(
          "select",
          {
            className: "cw-select cw-select-xs",
            value: r,
            onChange: (N) => U(Number(N.target.value)),
            children: p.map((N) => /* @__PURE__ */ l.jsxs("option", { value: N, children: [
              N,
              " ",
              u
            ] }, N))
          }
        )
      ] })
    ] }),
    M > 1 && /* @__PURE__ */ l.jsxs("div", { className: "cw-pager-controls", children: [
      /* @__PURE__ */ l.jsxs(
        "button",
        {
          type: "button",
          className: "cw-btn is-sm is-ghost",
          disabled: j <= 1,
          onClick: () => y(j - 1),
          children: [
            /* @__PURE__ */ l.jsx(qy, { size: 13 }),
            " 上一页"
          ]
        }
      ),
      /* @__PURE__ */ l.jsx("div", { className: "cw-pager-pages", children: b.map(
        (N, v) => N === "ellipsis" ? /* @__PURE__ */ l.jsx("span", { className: "cw-pager-ellipsis", children: "…" }, `e-${v}`) : /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: `cw-pager-num${N === j ? " is-active" : ""}`,
            onClick: () => y(N),
            children: N
          },
          N
        )
      ) }),
      /* @__PURE__ */ l.jsxs(
        "button",
        {
          type: "button",
          className: "cw-btn is-sm is-ghost",
          disabled: j >= M,
          onClick: () => y(j + 1),
          children: [
            "下一页 ",
            /* @__PURE__ */ l.jsx(Aa, { size: 13 })
          ]
        }
      )
    ] })
  ] });
}
const Jp = {
  anniversary: "每年纪念日",
  moment: "纪念卡片",
  countdown: "倒数日"
}, dw = {
  rose: "玫瑰火漆",
  amber: "琥珀暖灯",
  sage: "青苔手账",
  plum: "丁香夜读"
};
function Zy({
  ctx: c,
  petName: r = "她",
  compact: d = !1,
  defaultDate: u,
  onJumpDate: p,
  onOpenFullWall: y,
  onChanged: U
}) {
  const [M, j] = f.useState(null), [b, N] = f.useState(!0), [v, S] = f.useState(""), [H, A] = f.useState(""), [x, g] = f.useState(!1), [w, Q] = f.useState("all"), [G, O] = f.useState(1), [P, ae] = f.useState(12), [_, ee] = f.useState(!1), [ge, xe] = f.useState(""), [ze, ne] = f.useState(u || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)), [le, J] = f.useState(""), [Y, h] = f.useState("anniversary"), [$, R] = f.useState(!0), [ce, W] = f.useState("rose"), [je, Ce] = f.useState(""), [Se, z] = f.useState(!0), ie = f.useCallback(async () => {
    N(!0), S("");
    try {
      const me = await c.invoke("milestones_list");
      c.signal.aborted || (j(me), !u && me.today && !ge && ne(me.today));
    } catch (me) {
      c.signal.aborted || S(qe(me));
    } finally {
      c.signal.aborted || N(!1);
    }
  }, [c, u, ge]);
  f.useEffect(() => {
    ie();
  }, [ie]);
  const q = (me) => {
    xe(""), ne(u || M?.today || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)), J(""), h("anniversary"), R(!0), W("rose"), Ce(""), z(!0), ee(!0), A(""), S("");
  }, Z = (me) => {
    xe(me.id), ne(me.date), J(me.title), h(me.kind), R(me.repeatYearly), W(me.theme), Ce(me.userNote || ""), z(!!me.memoryId), ee(!0), A(""), S("");
  }, ke = async (me) => {
    if (me.preventDefault(), !(!le.trim() || !ze)) {
      g(!0), S(""), A("");
      try {
        const Le = await c.invoke("milestones_save", [{
          ...ge ? { id: ge } : {},
          date: ze,
          title: le.trim(),
          kind: Y,
          repeatYearly: $,
          theme: ce,
          userNote: je.trim(),
          remember: Se
        }]);
        j((at) => ({
          items: Le.items,
          upcoming: Le.upcoming,
          today: at?.today || ze
        })), ee(!1), A(ge ? "纪念卡片已更新。" : "纪念卡片已收进纪念墙。"), U?.();
      } catch (Le) {
        S(qe(Le));
      } finally {
        g(!1);
      }
    }
  }, Be = async (me) => {
    if (!(c.ui?.confirm && !await c.ui.confirm({
      title: `删除纪念卡片「${me.title}」？`,
      body: "删除后仅移出纪念墙，不会影响已写入记忆库的原文。"
    }))) {
      g(!0), S(""), A("");
      try {
        const Le = await c.invoke("milestones_delete", [me.id]);
        j((at) => ({
          items: Le.items,
          upcoming: Le.upcoming,
          today: at?.today || ""
        })), A(`已删除「${me.title}」。`), U?.();
      } catch (Le) {
        S(qe(Le));
      } finally {
        g(!1);
      }
    }
  }, Oe = async (me) => {
    g(!0), S(""), A("");
    try {
      const Le = await c.invoke("milestones_invite", [me]);
      Le.delivered ? A(
        me.cardId ? `已邀请${r}为「${me.title || "这张卡片"}」补写她的寄语，写好后会自动更新。` : `已邀请${r}为 ${Le.date} 写一张纪念卡片，写好后会自动出现在纪念墙。`
      ) : S(`邀请未能送达${r}（宿主未确认投递），请检查实例状态后重试。`);
    } catch (Le) {
      S(qe(Le));
    } finally {
      g(!1);
    }
  }, oe = M?.items ?? [], we = M?.upcoming ?? [], Qe = f.useMemo(() => w === "all" ? oe : oe.filter((me) => me.kind === w), [oe, w]), Ze = Math.max(1, Math.ceil(Qe.length / P)), tt = Math.min(G, Ze), it = f.useMemo(() => {
    if (d) return Qe.slice(0, 6);
    const me = (tt - 1) * P;
    return Qe.slice(me, me + P);
  }, [d, Qe, tt, P]);
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
    v && /* @__PURE__ */ l.jsx("div", { className: "cw-banner is-error", children: v }),
    H && /* @__PURE__ */ l.jsx("div", { className: "cw-banner", children: H }),
    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
      d ? /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: [
        "共珍藏 ",
        /* @__PURE__ */ l.jsx("b", { children: oe.length }),
        " 张纪念卡片",
        we.length > 0 && ` · 近期临近 ${we.length} 个`
      ] }) : /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: ["all", "anniversary", "moment", "countdown"].map((me) => /* @__PURE__ */ l.jsxs(
        "button",
        {
          type: "button",
          className: `cw-chip${w === me ? " is-active" : ""}`,
          onClick: () => {
            Q(me), O(1);
          },
          children: [
            me === "all" ? "全部" : Jp[me],
            /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: me === "all" ? oe.length : oe.filter((Le) => Le.kind === me).length })
          ]
        },
        me
      )) }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-sm is-primary",
            onClick: () => q(),
            children: [
              /* @__PURE__ */ l.jsx(qt, { size: 13 }),
              " 写纪念卡片"
            ]
          }
        ),
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-sm",
            disabled: x,
            onClick: () => void Oe({ date: u || M?.today }),
            children: [
              /* @__PURE__ */ l.jsx(ol, { size: 13 }),
              " 邀请",
              r,
              "写一张"
            ]
          }
        ),
        d && y && /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: "cw-btn is-sm is-ghost",
            onClick: y,
            children: "打开完整纪念墙"
          }
        )
      ] })
    ] }),
    we.length > 0 && /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-upcoming", children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: "var(--cw-accent)" }, children: [
        /* @__PURE__ */ l.jsx(_i, { size: 14 }),
        " 即将到来（30 天内）"
      ] }),
      /* @__PURE__ */ l.jsx("div", { className: "cw-chips", style: { marginTop: 6 }, children: we.slice(0, d ? 4 : 8).map((me) => /* @__PURE__ */ l.jsxs(
        "button",
        {
          type: "button",
          className: "cw-chip",
          onClick: () => p?.(me.nextDate),
          title: `点击定位到 ${me.nextDate}`,
          children: [
            /* @__PURE__ */ l.jsx("span", { children: me.label }),
            /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-danger", style: { padding: "1px 7px", fontSize: 11 }, children: me.daysLeft === 0 ? "就是今天" : `还有 ${me.daysLeft} 天` })
          ]
        },
        `${me.id}-${me.nextDate}`
      )) })
    ] }),
    _ && /* @__PURE__ */ l.jsxs("form", { className: "cw-card cw-stack-sm", onSubmit: (me) => void ke(me), children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }, children: [
        /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600, fontSize: 14 }, children: ge ? "编辑纪念卡片" : "写一张新的纪念卡片" }),
        /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: "cw-btn is-sm is-ghost",
            onClick: () => ee(!1),
            children: "取消"
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", style: { gap: 10 }, children: [
        /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
          /* @__PURE__ */ l.jsx("span", { children: "日期" }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "date",
              className: "cw-input",
              value: ze,
              onChange: (me) => ne(me.target.value),
              required: !0
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
          /* @__PURE__ */ l.jsx("span", { children: "卡片标题" }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              maxLength: 80,
              placeholder: "例如：一起折腾出工作台、相伴纪念日…",
              value: le,
              onChange: (me) => J(me.target.value),
              required: !0
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", style: { gap: 10 }, children: [
        /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
          /* @__PURE__ */ l.jsx("span", { children: "类型" }),
          /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-select",
              value: Y,
              onChange: (me) => {
                const Le = me.target.value;
                h(Le), Le === "anniversary" && R(!0), Le === "countdown" && R(!1);
              },
              children: [
                /* @__PURE__ */ l.jsx("option", { value: "anniversary", children: "每年纪念日（自动算周年）" }),
                /* @__PURE__ */ l.jsx("option", { value: "moment", children: "单次纪念卡片" }),
                /* @__PURE__ */ l.jsx("option", { value: "countdown", children: "未来倒数日" })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
          /* @__PURE__ */ l.jsx("span", { children: "印章色系" }),
          /* @__PURE__ */ l.jsx(
            "select",
            {
              className: "cw-select",
              value: ce,
              onChange: (me) => W(me.target.value),
              children: Object.entries(dw).map(([me, Le]) => /* @__PURE__ */ l.jsx("option", { value: me, children: Le }, me))
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
        /* @__PURE__ */ l.jsxs("span", { children: [
          "我想留下的话（可选，写完也可以邀请",
          r,
          "补一句）"
        ] }),
        /* @__PURE__ */ l.jsx(
          "textarea",
          {
            className: "cw-textarea",
            rows: 3,
            maxLength: 800,
            placeholder: "写下这一天最想记住的心情、细节或小约定…",
            value: je,
            onChange: (me) => Ce(me.target.value)
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12.5, color: "var(--cw-ink-2)" }, children: [
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "checkbox",
                checked: $,
                onChange: (me) => R(me.target.checked)
              }
            ),
            "每年同月同日循环亮起"
          ] }),
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "checkbox",
                checked: Se,
                onChange: (me) => z(me.target.checked)
              }
            ),
            "同步珍藏进长期记忆"
          ] })
        ] }),
        /* @__PURE__ */ l.jsx("button", { type: "submit", className: "cw-btn is-sm is-primary", disabled: x || !le.trim(), children: x ? "保存中…" : "保存纪念卡片" })
      ] })
    ] }),
    b && !M ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "26px 12px" }, children: "正在翻开纪念墙…" }) : it.length === 0 ? /* @__PURE__ */ l.jsxs("div", { className: "cw-empty", style: { padding: "28px 16px" }, children: [
      "还没有纪念卡片；点击上方「写纪念卡片」或「邀请",
      r,
      "写一张」，把值得珍藏的日子定格下来吧。"
    ] }) : /* @__PURE__ */ l.jsx("div", { className: "cw-milestone-grid", children: it.map((me) => /* @__PURE__ */ l.jsxs("article", { className: `cw-milestone-card tone-${me.theme}`, children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-head", children: [
        /* @__PURE__ */ l.jsxs("div", { style: { minWidth: 0 }, children: [
          /* @__PURE__ */ l.jsx("div", { className: "cw-milestone-title", children: me.title }),
          /* @__PURE__ */ l.jsx("div", { className: "cw-time", style: { marginTop: 2 }, children: /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-link-btn",
              onClick: () => p?.(me.date),
              title: "跳转到这一天的月历",
              children: [
                Cn(me.date),
                "（",
                me.date,
                "）"
              ]
            }
          ) })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", style: { justifyContent: "flex-end" }, children: [
          /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: Jp[me.kind] }),
          me.repeatYearly && /* @__PURE__ */ l.jsx("span", { className: "cw-pill", children: "每年" })
        ] })
      ] }),
      me.userNote && /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-note", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-note-label", children: [
          /* @__PURE__ */ l.jsx(Mi, { size: 11 }),
          " 你的寄语"
        ] }),
        /* @__PURE__ */ l.jsx("p", { className: "cw-prose", style: { fontSize: 13 }, children: me.userNote })
      ] }),
      me.companionNote && /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-note is-companion", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-note-label", children: [
          /* @__PURE__ */ l.jsx(ja, { size: 11 }),
          " ",
          r,
          "的寄语",
          me.companionMood && /* @__PURE__ */ l.jsx("span", { className: "cw-pill", style: { padding: "1px 7px", fontSize: 10.5 }, children: me.companionMood })
        ] }),
        /* @__PURE__ */ l.jsx("p", { className: "cw-prose", style: { fontSize: 13 }, children: me.companionNote })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-foot", children: [
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-sm is-ghost",
            disabled: x,
            onClick: () => void Oe({ cardId: me.id, date: me.date, title: me.title }),
            children: [
              /* @__PURE__ */ l.jsx(ol, { size: 12 }),
              " ",
              me.companionNote ? "请她续写" : "邀请她补一句"
            ]
          }
        ),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
          /* @__PURE__ */ l.jsx(
            "button",
            {
              type: "button",
              className: "cw-btn is-sm is-ghost",
              onClick: () => Z(me),
              title: "编辑",
              children: /* @__PURE__ */ l.jsx(oo, { size: 12 })
            }
          ),
          /* @__PURE__ */ l.jsx(
            "button",
            {
              type: "button",
              className: "cw-btn is-sm is-danger",
              disabled: x,
              onClick: () => void Be(me),
              title: "删除",
              children: /* @__PURE__ */ l.jsx(Gt, { size: 12 })
            }
          )
        ] })
      ] })
    ] }, me.id)) }),
    !d && /* @__PURE__ */ l.jsx(
      Ai,
      {
        page: tt,
        pageSize: P,
        totalItems: Qe.length,
        unitLabel: "张卡片",
        pageSizeOptions: [6, 12, 24],
        onPageChange: (me) => O(me),
        onPageSizeChange: (me) => {
          ae(me), O(1);
        }
      }
    )
  ] });
}
function fw({ ctx: c, dashboard: r, loadingDashboard: d, navigate: u, refreshDashboard: p, petDisplayName: y }) {
  const [U, M] = f.useState({}), [j, b] = f.useState("all"), [N, v] = f.useState([]), [S, H] = f.useState(!1), [A, x] = f.useState("");
  f.useEffect(() => {
    let ae = !0;
    return (async () => {
      H(!0), x("");
      try {
        const [ee, ge, xe] = await Promise.all([
          c.invoke("records", [120, 0, "person", !1]),
          c.invoke("records", [120, 0, "self", !1]),
          c.invoke("records", [120, 0, "rule", !1])
        ]);
        if (!ae || c.signal.aborted) return;
        const ze = [
          ...ee?.records ?? [],
          ...ge?.records ?? [],
          ...xe?.records ?? []
        ].sort((ne, le) => Date.parse(le.ts) - Date.parse(ne.ts));
        v(ze);
      } catch (ee) {
        ae && !c.signal.aborted && x(qe(ee));
      } finally {
        ae && !c.signal.aborted && H(!1);
      }
    })(), () => {
      ae = !1;
    };
  }, [c]);
  const g = f.useMemo(() => j === "all" ? N : N.filter((ae) => ae.kind === j), [N, j]), w = f.useMemo(() => {
    const ae = {
      person: 0,
      self: 0,
      rule: 0,
      episode: 0,
      fact: 0,
      thread: 0
    };
    for (const _ of N)
      ae[_.kind] = (ae[_.kind] || 0) + 1;
    return ae;
  }, [N]);
  if (!r)
    return /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: d ? "正在加载关系档案…" : "暂无关系数据。" });
  const Q = r.relationship, G = Math.max(0, Math.min(100, Math.round((Q.closeness ?? 0.5) * 100))), O = r.model.length > 0 && r.model.every((ae) => U[ae.key] === !0), P = () => {
    const ae = {};
    for (const _ of r.model)
      ae[_.key] = !O;
    M(ae);
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
          /* @__PURE__ */ l.jsx(Mi, { size: 14 }),
          " 关系档案"
        ] }),
        Q.daysTogether && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-accent", children: [
          "相伴第 ",
          Q.daysTogether,
          " 天"
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", style: { alignItems: "center" }, children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 6 }, children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "baseline", gap: 10 }, children: [
            /* @__PURE__ */ l.jsxs("span", { style: { fontSize: 32, fontWeight: 700, fontVariantNumeric: "tabular-nums" }, children: [
              G,
              "%"
            ] }),
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 13.5, color: "var(--cw-ink-2)" }, children: "亲密度" })
          ] }),
          /* @__PURE__ */ l.jsx("div", { className: "cw-bar-track", children: /* @__PURE__ */ l.jsx("div", { className: "cw-bar-fill", style: { width: `${Math.max(4, G)}%` } }) })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-3", style: { gap: 10 }, children: [
          /* @__PURE__ */ l.jsxs("div", { className: "cw-card", style: { padding: "10px 12px", background: "var(--cw-surface-muted)" }, children: [
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: "称呼" }),
            /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600 }, children: Q.name || "未记录" })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { className: "cw-card", style: { padding: "10px 12px", background: "var(--cw-surface-muted)" }, children: [
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: "关系" }),
            /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600 }, children: Q.relation || "陪伴" })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { className: "cw-card", style: { padding: "10px 12px", background: "var(--cw-surface-muted)" }, children: [
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: "生日" }),
            /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600 }, children: Q.birthday || "未记录" })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-strip", style: { background: "var(--cw-surface-muted)", marginTop: 6 }, children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: Q.memories }),
          /* @__PURE__ */ l.jsx("span", { children: "条共同记忆" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: Q.promises }),
          /* @__PURE__ */ l.jsx("span", { children: "个未完成约定" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: Q.surfaced }),
          /* @__PURE__ */ l.jsx("span", { children: "次回忆浮现" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: Q.notes.length }),
          /* @__PURE__ */ l.jsx("span", { children: "条关系备注" })
        ] })
      ] }),
      Q.notes.length > 0 && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { marginTop: 6 }, children: [
        /* @__PURE__ */ l.jsx("div", { className: "cw-section-title", style: { marginBottom: 4 }, children: "关系备注" }),
        Q.notes.map((ae, _) => /* @__PURE__ */ l.jsx("div", { className: "cw-callout", style: { marginTop: 0 }, children: ae }, _))
      ] })
    ] }),
    /* @__PURE__ */ l.jsx(
      Ga,
      {
        title: "我们的纪念墙",
        icon: /* @__PURE__ */ l.jsx(_i, { size: 14 }),
        defaultOpen: !0,
        children: /* @__PURE__ */ l.jsx(
          Zy,
          {
            ctx: c,
            petName: y || "她",
            compact: !0,
            onJumpDate: (ae) => u("calendar", { subTab: "month", date: ae }),
            onOpenFullWall: () => u("calendar", { subTab: "wall" }),
            onChanged: () => void p()
          }
        )
      }
    ),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
          /* @__PURE__ */ l.jsx(I0, { size: 14 }),
          " 她对你的理解（用户模型）"
        ] }),
        r.model.length > 0 && /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-ghost is-sm", onClick: P, children: O ? "全部展开依据原文" : "全部折叠依据原文" })
      ] }),
      r.model.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "26px 16px" }, children: "记忆还不够多，暂时还没有归纳出用户模型条目。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: r.model.map((ae) => {
        const _ = U[ae.key] === !0, ee = ae.kind === "hypothesis" || ae.kind === "推测";
        return /* @__PURE__ */ l.jsxs(
          "article",
          {
            style: {
              padding: "15px 16px",
              borderRadius: "var(--cw-radius-md)",
              background: "var(--cw-surface-muted)",
              border: "1px solid var(--cw-border)"
            },
            children: [
              /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", children: [
                /* @__PURE__ */ l.jsx("span", { className: `cw-pill ${ee ? "tone-warn" : "tone-ok"}`, children: ae.kind }),
                /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
                  "置信度 ",
                  Math.round((ae.confidence ?? 0) * 100),
                  "%"
                ] }),
                /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
                  "依据 ",
                  ae.evidence,
                  " 条"
                ] })
              ] }),
              /* @__PURE__ */ l.jsx("p", { className: "cw-prose", children: ae.text }),
              ae.evidenceRecords.length > 0 && /* @__PURE__ */ l.jsxs("div", { style: { marginTop: 10 }, children: [
                /* @__PURE__ */ l.jsxs(
                  "button",
                  {
                    type: "button",
                    className: "cw-btn is-ghost is-sm",
                    style: { paddingLeft: 0 },
                    onClick: () => M((ge) => ({
                      ...ge,
                      [ae.key]: !ge[ae.key]
                    })),
                    children: [
                      _ ? /* @__PURE__ */ l.jsx(Aa, { size: 14 }) : /* @__PURE__ */ l.jsx(Wa, { size: 14 }),
                      "依据原文（",
                      ae.evidenceRecords.length,
                      " 条）"
                    ]
                  }
                ),
                !_ && /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { marginTop: 8, gap: 8 }, children: ae.evidenceRecords.map((ge) => /* @__PURE__ */ l.jsxs(
                  "div",
                  {
                    style: {
                      padding: "10px 12px",
                      borderRadius: "var(--cw-radius-sm)",
                      background: "var(--cw-surface)",
                      border: "1px solid var(--cw-border)"
                    },
                    children: [
                      /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", style: { marginBottom: 4 }, children: [
                        /* @__PURE__ */ l.jsx("span", { className: `cw-pill tone-${Ea[ge.kind]?.tone || "fact"}`, children: Ea[ge.kind]?.label || ge.kind }),
                        /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: ge.date })
                      ] }),
                      /* @__PURE__ */ l.jsx("p", { className: "cw-prose", style: { fontSize: 13.5 }, children: ge.text })
                    ]
                  },
                  ge.id
                )) })
              ] })
            ]
          },
          ae.key
        );
      }) })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
          /* @__PURE__ */ l.jsx(T0, { size: 14 }),
          " 人物认知 · 自我信念 · 自定规矩"
        ] }),
        /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: [
          ["all", "全部", N.length],
          ["person", "关于你", w.person],
          ["self", "她的信念", w.self],
          ["rule", "自定规矩", w.rule]
        ].map(([ae, _, ee]) => /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: `cw-chip${j === ae ? " is-active" : ""}`,
            onClick: () => b(ae),
            children: [
              _,
              " ",
              /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: ee })
            ]
          },
          ae
        )) })
      ] }),
      A && /* @__PURE__ */ l.jsxs("div", { className: "cw-banner is-error", children: [
        "加载维度表失败：",
        A
      ] }),
      S && N.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "24px 16px" }, children: "正在整理人物与信念记录…" }) : g.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "24px 16px" }, children: "这一分类下还没有记录。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-table-wrap", children: /* @__PURE__ */ l.jsxs("table", { className: "cw-table", children: [
        /* @__PURE__ */ l.jsx("thead", { children: /* @__PURE__ */ l.jsxs("tr", { children: [
          /* @__PURE__ */ l.jsx("th", { style: { width: 96 }, children: "类别" }),
          /* @__PURE__ */ l.jsx("th", { children: "完整内容" }),
          /* @__PURE__ */ l.jsx("th", { style: { width: 84 }, children: "重要度" }),
          /* @__PURE__ */ l.jsx("th", { style: { width: 110 }, children: "记录日期" })
        ] }) }),
        /* @__PURE__ */ l.jsx("tbody", { children: g.map((ae) => {
          const _ = Ea[ae.kind] ?? { label: ae.kind, tone: "fact" }, ee = typeof ae.details?.topic == "string" ? ae.details.topic : "", ge = Array.isArray(ae.details?.evidenceRefs) ? ae.details.evidenceRefs.length : 0;
          return /* @__PURE__ */ l.jsxs("tr", { children: [
            /* @__PURE__ */ l.jsx("td", { children: /* @__PURE__ */ l.jsx("span", { className: `cw-pill tone-${_.tone}`, children: _.label }) }),
            /* @__PURE__ */ l.jsxs("td", { children: [
              ee && /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, fontWeight: 600, color: "var(--cw-accent)", marginBottom: 3 }, children: ee }),
              /* @__PURE__ */ l.jsx("div", { className: "cw-prose", style: { fontSize: 13.5 }, children: ae.text }),
              ge > 0 && /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 11.5, color: "var(--cw-ink-3)", marginTop: 4 }, children: [
                "引用依据 ",
                ge,
                " 条"
              ] })
            ] }),
            /* @__PURE__ */ l.jsxs("td", { style: { fontVariantNumeric: "tabular-nums", color: "var(--cw-ink-2)" }, children: [
              Math.round((ae.importance ?? 0) * 100),
              "%"
            ] }),
            /* @__PURE__ */ l.jsx("td", { style: { fontVariantNumeric: "tabular-nums", color: "var(--cw-ink-3)", whiteSpace: "nowrap" }, children: ae.date || Cl(ae.ts) })
          ] }, ae.id);
        }) })
      ] }) })
    ] })
  ] });
}
const mw = ["episode", "fact", "person", "thread", "self", "rule"];
function jn({
  record: c,
  compact: r = !1,
  extraMeta: d,
  footer: u,
  onSelect: p,
  onEdit: y,
  onTogglePin: U,
  onToggleArchive: M,
  onDelete: j
}) {
  const [b, N] = f.useState(!1), [v, S] = f.useState(!1), [H, A] = f.useState(c.kind), [x, g] = f.useState(c.date || Cl(c.ts)), [w, Q] = f.useState(c.text), [G, O] = f.useState(Math.round((c.importance ?? 0.6) * 100)), [P, ae] = f.useState((c.tags || []).join(", ")), [_, ee] = f.useState(
    typeof c.details?.howIFelt == "string" ? c.details.howIFelt : ""
  ), [ge, xe] = f.useState(
    c.kind === "rule" || c.details?.pinned === !0
  ), ze = Ea[c.kind] ?? { label: c.kind, tone: "fact" }, ne = ld(c), le = typeof c.details?.howIFelt == "string" ? c.details.howIFelt.trim() : "", J = Array.isArray(c.tags) && c.tags.includes("musing"), Y = c.kind === "rule" || c.details?.pinned === !0, h = c.kind === "thread", $ = h ? String(c.details?.status || "open") : "", R = h && c.details?.due ? String(c.details.due) : "", ce = h ? Ci(R) : null, W = (c.tags || []).filter((Z) => Z !== "musing"), je = !!(y || U || M || j);
  let Ce = "", Se = "";
  h && $ !== "done" && $ !== "dropped" ? ce === null ? (Ce = "未定日期", Se = "tone-accent") : ce > 0 ? (Ce = `已过期 ${ce} 天`, Se = "tone-danger") : ce === 0 ? (Ce = "就在今天", Se = "tone-warn") : (Ce = `还有 ${-ce} 天`, Se = "tone-ok") : h && $ === "done" ? (Ce = "已完成", Se = "tone-ok") : h && $ === "dropped" && (Ce = "已搁置");
  const z = () => {
    A(c.kind), g(c.date || Cl(c.ts)), Q(c.text), O(Math.round((c.importance ?? 0.6) * 100)), ae((c.tags || []).join(", ")), ee(typeof c.details?.howIFelt == "string" ? c.details.howIFelt : ""), xe(c.kind === "rule" || c.details?.pinned === !0), N(!0);
  }, ie = async (Z) => {
    if (Z.preventDefault(), !(!y || !w.trim())) {
      S(!0);
      try {
        await y({
          id: c.id,
          kind: H,
          date: x,
          text: w.trim(),
          importance: Math.max(0, Math.min(1, G / 100)),
          tags: P,
          howIFelt: _.trim(),
          pinned: H === "rule" ? !0 : ge
        }), N(!1);
      } finally {
        S(!1);
      }
    }
  }, q = async (Z) => {
    S(!0);
    try {
      await Z();
    } finally {
      S(!1);
    }
  };
  return /* @__PURE__ */ l.jsxs(
    "article",
    {
      className: `cw-memory-card${c.archived ? " is-archived" : ""}`,
      "data-emo": ne.label || void 0,
      style: {
        padding: r ? "14px 16px 14px 18px" : void 0,
        cursor: p && !b ? "pointer" : void 0
      },
      onClick: p && !b ? () => p(c) : void 0,
      children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", children: [
          /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: Ey(c.ts) }),
          /* @__PURE__ */ l.jsx("span", { className: `cw-pill tone-${ze.tone}`, children: ze.label }),
          Y && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-warn", title: "已锁定：永久豁免自动衰减与合并", children: [
            /* @__PURE__ */ l.jsx(Kp, { size: 10 }),
            " 已锁定"
          ] }),
          J && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-violet", children: "胡思乱想" }),
          ne.label && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill cw-emo-pill", "data-emo": ne.label, children: [
            ne.label,
            ne.intensity > 0 && /* @__PURE__ */ l.jsx("span", { className: "cw-intensity-bar", title: `强度 ${Math.round(ne.intensity * 100)}%`, children: /* @__PURE__ */ l.jsx("i", { style: { width: `${Math.min(100, Math.round(ne.intensity * 100))}%` } }) })
          ] }),
          Ce && /* @__PURE__ */ l.jsx("span", { className: `cw-pill ${Se}`, children: Ce }),
          c.archived && /* @__PURE__ */ l.jsx("span", { className: "cw-pill", children: "已归档" }),
          d,
          /* @__PURE__ */ l.jsxs("span", { className: "cw-time", style: { marginLeft: "auto" }, children: [
            "重要度 ",
            Math.round((c.importance ?? 0) * 100),
            "%"
          ] })
        ] }),
        b ? /* @__PURE__ */ l.jsxs(
          "form",
          {
            className: "cw-stack-sm",
            style: { marginTop: 8 },
            onClick: (Z) => Z.stopPropagation(),
            onSubmit: (Z) => void ie(Z),
            children: [
              /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", style: { gap: 8 }, children: [
                /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
                  /* @__PURE__ */ l.jsx("span", { children: "记忆类型" }),
                  /* @__PURE__ */ l.jsx(
                    "select",
                    {
                      className: "cw-select",
                      value: H,
                      onChange: (Z) => A(Z.target.value),
                      children: mw.map((Z) => /* @__PURE__ */ l.jsx("option", { value: Z, children: Ea[Z]?.label || Z }, Z))
                    }
                  )
                ] }),
                /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
                  /* @__PURE__ */ l.jsx("span", { children: "发生日期" }),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "date",
                      className: "cw-input",
                      value: x,
                      onChange: (Z) => g(Z.target.value)
                    }
                  )
                ] })
              ] }),
              /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
                /* @__PURE__ */ l.jsx("span", { children: "记忆正文" }),
                /* @__PURE__ */ l.jsx(
                  "textarea",
                  {
                    className: "cw-textarea",
                    rows: 3,
                    maxLength: 600,
                    value: w,
                    onChange: (Z) => Q(Z.target.value),
                    required: !0
                  }
                )
              ] }),
              H === "episode" && /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
                /* @__PURE__ */ l.jsx("span", { children: "她当时的感受（可选）" }),
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    maxLength: 200,
                    value: _,
                    onChange: (Z) => ee(Z.target.value)
                  }
                )
              ] }),
              /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", style: { gap: 8 }, children: [
                /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
                  /* @__PURE__ */ l.jsx("span", { children: "标签（逗号或空格分隔）" }),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "text",
                      className: "cw-input",
                      placeholder: "例如：milestone, lora",
                      value: P,
                      onChange: (Z) => ae(Z.target.value)
                    }
                  )
                ] }),
                /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
                  /* @__PURE__ */ l.jsxs("span", { children: [
                    "重要度：",
                    G,
                    "%"
                  ] }),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "range",
                      min: 10,
                      max: 100,
                      step: 5,
                      value: G,
                      onChange: (Z) => O(Number(Z.target.value))
                    }
                  )
                ] })
              ] }),
              /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
                /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--cw-ink-2)", cursor: "pointer" }, children: [
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "checkbox",
                      checked: H === "rule" ? !0 : ge,
                      disabled: H === "rule",
                      onChange: (Z) => xe(Z.target.checked)
                    }
                  ),
                  "锁定永不衰减与合并"
                ] }),
                /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
                  /* @__PURE__ */ l.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "cw-btn is-sm is-ghost",
                      disabled: v,
                      onClick: () => N(!1),
                      children: [
                        /* @__PURE__ */ l.jsx(uo, { size: 12 }),
                        " 取消"
                      ]
                    }
                  ),
                  /* @__PURE__ */ l.jsxs(
                    "button",
                    {
                      type: "submit",
                      className: "cw-btn is-sm is-primary",
                      disabled: v || !w.trim(),
                      children: [
                        /* @__PURE__ */ l.jsx(wa, { size: 12 }),
                        " ",
                        v ? "保存中…" : "保存修订"
                      ]
                    }
                  )
                ] })
              ] })
            ]
          }
        ) : /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
          /* @__PURE__ */ l.jsx("p", { className: "cw-prose", children: c.text }),
          le && /* @__PURE__ */ l.jsxs("div", { className: "cw-callout is-felt", children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-callout-label", children: "她当时的感受" }),
            le
          ] }),
          ne.cause && /* @__PURE__ */ l.jsxs("div", { className: "cw-callout is-emo", children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-callout-label", children: "情绪缘由" }),
            ne.cause
          ] }),
          h && R && /* @__PURE__ */ l.jsxs("div", { className: "cw-callout is-promise", children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-callout-label", children: "约定时间说明" }),
            R
          ] }),
          (W.length > 0 || u || je) && /* @__PURE__ */ l.jsxs(
            "div",
            {
              className: "cw-tag-row",
              style: { alignItems: "center", justifyContent: "space-between", gap: 8 },
              onClick: (Z) => Z.stopPropagation(),
              children: [
                /* @__PURE__ */ l.jsx("div", { className: "cw-tag-row", style: { marginTop: 0 }, children: W.map((Z) => /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
                  "#",
                  Z
                ] }, Z)) }),
                /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginLeft: "auto" }, children: [
                  u,
                  U && c.kind !== "rule" && /* @__PURE__ */ l.jsxs(
                    "button",
                    {
                      type: "button",
                      className: `cw-btn is-sm ${Y ? "is-primary" : "is-ghost"}`,
                      disabled: v,
                      title: Y ? "取消锁定" : "锁定这条记忆，永不衰减与合并",
                      onClick: () => void q(() => U(c, !Y)),
                      children: [
                        /* @__PURE__ */ l.jsx(Kp, { size: 12 }),
                        " ",
                        Y ? "已锁" : "锁定"
                      ]
                    }
                  ),
                  y && /* @__PURE__ */ l.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "cw-btn is-sm is-ghost",
                      disabled: v,
                      title: "编辑正文、日期、标签或重要度",
                      onClick: z,
                      children: [
                        /* @__PURE__ */ l.jsx(oo, { size: 12 }),
                        " 编辑"
                      ]
                    }
                  ),
                  M && /* @__PURE__ */ l.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "cw-btn is-sm is-ghost",
                      disabled: v,
                      title: c.archived ? "从归档恢复这条记忆" : "手动归档（移出日常检索但保留原文）",
                      onClick: () => void q(() => M(c, !c.archived)),
                      children: [
                        c.archived ? /* @__PURE__ */ l.jsx(n1, { size: 12 }) : /* @__PURE__ */ l.jsx(c1, { size: 12 }),
                        c.archived ? "恢复" : "归档"
                      ]
                    }
                  ),
                  j && /* @__PURE__ */ l.jsx(
                    "button",
                    {
                      type: "button",
                      className: "cw-btn is-sm is-danger",
                      disabled: v,
                      title: "删除这条记忆",
                      onClick: () => void q(() => j(c)),
                      children: /* @__PURE__ */ l.jsx(Gt, { size: 12 })
                    }
                  )
                ] })
              ]
            }
          )
        ] })
      ]
    }
  );
}
const hw = ["一", "二", "三", "四", "五", "六", "日"], Fp = "cw.cal.showGrid", Pp = "cw.cal.showDetail", pw = {
  孤独: "var(--cw-emo-lonely)",
  焦虑: "var(--cw-emo-anxious)",
  疲惫: "var(--cw-emo-tired)",
  难过: "var(--cw-emo-sad)",
  开心: "var(--cw-emo-happy)",
  烦躁: "var(--cw-emo-angry)"
};
function ey(c, r) {
  const [d, u] = c.split("-").map(Number), p = new Date(Date.UTC(d, u - 1 + r, 1));
  return `${p.getUTCFullYear()}-${String(p.getUTCMonth() + 1).padStart(2, "0")}`;
}
function Zu({ code: c, size: r = 13 }) {
  return c >= 95 ? /* @__PURE__ */ l.jsx(k1, { size: r }) : c >= 71 && c <= 86 ? /* @__PURE__ */ l.jsx(M1, { size: r }) : c >= 51 && c <= 67 || c >= 80 && c <= 82 ? /* @__PURE__ */ l.jsx(_1, { size: r }) : c === 0 || c === 1 ? /* @__PURE__ */ l.jsx(kn, { size: r }) : c === 2 ? /* @__PURE__ */ l.jsx(A1, { size: r }) : /* @__PURE__ */ l.jsx(By, { size: r });
}
function yw({
  ctx: c,
  dashboard: r,
  navigate: d,
  initialSubTab: u,
  initialDate: p,
  refreshDashboard: y,
  petDisplayName: U
}) {
  const M = U || "她", j = r?.now.date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), [b, N] = f.useState(() => u === "wall" ? "wall" : "month"), [v, S] = f.useState(() => (p || j).slice(0, 7)), [H, A] = f.useState(() => p || j), [x, g] = f.useState(null), [w, Q] = f.useState(null), [G, O] = f.useState(!0), [P, ae] = f.useState(!1), [_, ee] = f.useState(!1), [ge, xe] = f.useState(""), [ze, ne] = f.useState(""), [le, J] = f.useState(""), [Y, h] = f.useState(() => {
    try {
      return c.memo?.get(Fp, !0) !== !1;
    } catch {
      return !0;
    }
  }), [$, R] = f.useState(() => {
    try {
      return c.memo?.get(Pp, !0) !== !1;
    } catch {
      return !0;
    }
  }), [ce, W] = f.useState({}), [je, Ce] = f.useState(!1), [Se, z] = f.useState(""), [ie, q] = f.useState("moment"), [Z, ke] = f.useState("rose"), [Be, Oe] = f.useState(""), [oe, we] = f.useState(!1), [Qe, Ze] = f.useState(!0), [tt, it] = f.useState(!1);
  f.useEffect(() => {
    (u === "wall" || u === "month") && N(u);
  }, [u]), f.useEffect(() => {
    p && /^\d{4}-\d{2}-\d{2}$/.test(p) && (A(p), S(p.slice(0, 7)));
  }, [p]);
  const me = () => {
    h((L) => {
      const De = !L;
      try {
        c.memo?.set(Fp, De);
      } catch {
      }
      return De;
    });
  }, Le = () => {
    R((L) => {
      const De = !L;
      try {
        c.memo?.set(Pp, De);
      } catch {
      }
      return De;
    });
  }, at = f.useCallback(async (L) => {
    O(!0), xe("");
    try {
      const De = await c.invoke("calendar_month", [L]);
      c.signal.aborted || g(De);
    } catch (De) {
      c.signal.aborted || xe(qe(De));
    } finally {
      c.signal.aborted || O(!1);
    }
  }, [c]), Pe = f.useCallback(async (L) => {
    ae(!0);
    try {
      const De = await c.invoke("calendar_day", [L]);
      c.signal.aborted || Q(De);
    } catch (De) {
      c.signal.aborted || xe(qe(De));
    } finally {
      c.signal.aborted || ae(!1);
    }
  }, [c]);
  f.useEffect(() => {
    at(v);
  }, [v, at]), f.useEffect(() => {
    Pe(H);
  }, [H, Pe]);
  const kt = f.useMemo(() => {
    const De = (/* @__PURE__ */ new Date(`${v}-01T12:00:00Z`)).getUTCDay();
    return De === 0 ? 6 : De - 1;
  }, [v]), [_t, rt] = v.split("-").map(Number), I = f.useCallback((L) => {
    if (!w) return !0;
    switch (L) {
      case "weather":
        return !!w.weather;
      case "milestones":
        return w.milestones.length > 0 || je;
      case "todos":
        return w.todos.length > 0;
      case "actual":
        return w.actual.done.length > 0;
      case "plan":
        return !!(w.plan && w.plan.items.length > 0);
      case "journal":
        return w.journal.length > 0;
      case "memories":
        return w.memories.length > 0;
      default:
        return !0;
    }
  }, [w, je]), ue = (L) => L in ce ? !!ce[L] : I(L), fe = (L) => {
    W({
      weather: L,
      milestones: L,
      todos: L,
      actual: L,
      plan: L,
      journal: L,
      memories: L
    });
  }, Ne = async () => {
    ee(!0), xe(""), ne("");
    try {
      const L = await c.invoke("calendar_refresh_statutory", [_t]);
      ne(`已同步 ${L.year} 年法定放假与调休安排（共 ${L.count} 天标记）。`), await Promise.all([at(v), Pe(H)]);
    } catch (L) {
      xe(qe(L));
    } finally {
      ee(!1);
    }
  }, _e = async (L) => {
    if (L.preventDefault(), !!le.trim()) {
      ne(""), xe("");
      try {
        await c.invoke("todos_add", [{
          track: "personal",
          text: le.trim(),
          dueDate: H,
          shareWithCompanion: !0
        }]), J(""), ne(`已为 ${H} 添加一条待办。`), await Promise.all([Pe(H), at(v)]);
      } catch (De) {
        xe(qe(De));
      }
    }
  }, $e = async () => {
    ne(""), xe(""), it(!0);
    try {
      const L = await c.invoke("life_request_plan", [H]);
      L.delivered ? ne(`已向${M}发出 ${H} 规划邀请（推荐日型：${L.dayType}），她想好后会自动写回。`) : xe(`未能送达 ${H} 规划邀请（宿主未确认投递），请检查实例是否在线后重试。`), await Promise.all([Pe(H), at(v)]);
    } catch (L) {
      xe(qe(L));
    } finally {
      it(!1);
    }
  }, We = async (L) => {
    if (L.preventDefault(), !!Se.trim()) {
      it(!0), xe(""), ne("");
      try {
        await c.invoke("milestones_save", [{
          date: H,
          title: Se.trim(),
          kind: ie,
          repeatYearly: oe,
          theme: Z,
          userNote: Be.trim(),
          remember: Qe
        }]), z(""), Oe(""), Ce(!1), ne(`已为 ${H} 珍藏一张纪念卡片。`), await Promise.all([Pe(H), at(v), y()]);
      } catch (De) {
        xe(qe(De));
      } finally {
        it(!1);
      }
    }
  }, Me = async (L) => {
    it(!0), xe(""), ne("");
    try {
      (await c.invoke("milestones_invite", [{
        date: H,
        ...L
      }])).delivered ? ne(
        L.cardId ? `已邀请${M}为「${L.title || "这张纪念卡"}」写下她的寄语。` : `已邀请${M}为 ${H} 写一张纪念卡片。`
      ) : xe(`邀请未能送达${M}（宿主未确认投递），请检查实例状态后重试。`);
    } catch (De) {
      xe(qe(De));
    } finally {
      it(!1);
    }
  }, bt = Y && $ ? "cw-cal-layout" : "cw-cal-layout is-single";
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-subtabs", role: "tablist", children: [
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": b === "month",
            className: `cw-subtab${b === "month" ? " is-active" : ""}`,
            onClick: () => N("month"),
            children: [
              /* @__PURE__ */ l.jsx(bn, { size: 14 }),
              " 时光月历"
            ]
          }
        ),
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": b === "wall",
            className: `cw-subtab${b === "wall" ? " is-active" : ""}`,
            onClick: () => N("wall"),
            children: [
              /* @__PURE__ */ l.jsx(_i, { size: 14 }),
              " 纪念墙",
              (x?.upcomingMilestones?.length ?? 0) > 0 && /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: x?.upcomingMilestones.length })
            ]
          }
        )
      ] }),
      b === "month" && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: `cw-btn is-sm${Y ? "" : " is-primary"}`,
            onClick: me,
            children: [
              Y ? /* @__PURE__ */ l.jsx(sd, { size: 13 }) : /* @__PURE__ */ l.jsx(Nn, { size: 13 }),
              Y ? "收起月历块" : "展开月历块"
            ]
          }
        ),
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: `cw-btn is-sm${$ ? "" : " is-primary"}`,
            onClick: Le,
            children: [
              $ ? /* @__PURE__ */ l.jsx(sd, { size: 13 }) : /* @__PURE__ */ l.jsx(Nn, { size: 13 }),
              $ ? "收起当日详情" : "展开当日详情"
            ]
          }
        )
      ] })
    ] }),
    ge && /* @__PURE__ */ l.jsx("div", { className: "cw-banner is-error", children: ge }),
    ze && /* @__PURE__ */ l.jsx("div", { className: "cw-banner", children: ze }),
    b === "wall" ? /* @__PURE__ */ l.jsx(
      Zy,
      {
        ctx: c,
        petName: M,
        defaultDate: H,
        onJumpDate: (L) => {
          A(L), S(L.slice(0, 7)), N("month"), R(!0);
        },
        onChanged: () => {
          Promise.all([at(v), Pe(H), y()]);
        }
      }
    ) : !Y && !$ ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "月历块和当日详情块都收起来啦；点右上角的按钮就能随时展开任意一块。" }) : /* @__PURE__ */ l.jsxs("div", { className: bt, children: [
      Y && /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-icon-btn",
                title: "上个月",
                onClick: () => S((L) => ey(L, -1)),
                children: /* @__PURE__ */ l.jsx(qy, { size: 15 })
              }
            ),
            /* @__PURE__ */ l.jsxs("h3", { style: { margin: 0, fontSize: 17, fontWeight: 600, minWidth: 112, textAlign: "center" }, children: [
              _t,
              " 年 ",
              rt,
              " 月"
            ] }),
            /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-icon-btn",
                title: "下个月",
                onClick: () => S((L) => ey(L, 1)),
                children: /* @__PURE__ */ l.jsx(Aa, { size: 15 })
              }
            ),
            /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm is-ghost",
                onClick: () => {
                  const L = x?.today || j;
                  S(L.slice(0, 7)), A(L);
                },
                children: "回到今天"
              }
            ),
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm is-ghost",
                disabled: _,
                onClick: () => void Ne(),
                title: `联网同步 ${_t} 年国务院法定放假与调休数据`,
                children: [
                  /* @__PURE__ */ l.jsx(Oa, { size: 12 }),
                  " ",
                  _ ? "同步中…" : "同步休班"
                ]
              }
            )
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11.5, color: "var(--cw-ink-3)" }, children: [
            /* @__PURE__ */ l.jsxs("span", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { className: "cw-cal-badge is-off", children: "休" }),
              " 放假"
            ] }),
            /* @__PURE__ */ l.jsxs("span", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { className: "cw-cal-badge is-work", children: "班" }),
              " 调休"
            ] }),
            /* @__PURE__ */ l.jsxs("span", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { className: "cw-cal-dot", style: { background: "var(--cw-sage)" } }),
              " 实录"
            ] }),
            /* @__PURE__ */ l.jsxs("span", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { className: "cw-cal-dot", style: { background: "var(--cw-plum)" } }),
              " 记忆"
            ] }),
            /* @__PURE__ */ l.jsxs("span", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { className: "cw-cal-dot", style: { background: "var(--cw-amber)" } }),
              " 手记"
            ] }),
            /* @__PURE__ */ l.jsxs("span", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { className: "cw-cal-dot", style: { background: "var(--cw-rose)" } }),
              " 待办/纪念"
            ] })
          ] })
        ] }),
        /* @__PURE__ */ l.jsx("div", { className: "cw-cal-weekdays", children: hw.map((L) => /* @__PURE__ */ l.jsxs("div", { children: [
          "周",
          L
        ] }, L)) }),
        G && !x ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在铺开时光月历…" }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-cal-grid", children: [
          Array.from({ length: kt }).map((L, De) => /* @__PURE__ */ l.jsx("div", { className: "cw-cal-cell is-empty" }, `blank-${De}`)),
          (x?.days ?? []).map((L) => {
            const De = L.date === x?.today, xt = L.date === H, Dt = Number(L.date.slice(8, 10)), Qt = L.dominantEmotion ? pw[L.dominantEmotion] : void 0, sa = L.milestoneLabel || L.specialLabel || L.holidayName || L.solarTerm || L.lunarShort, lt = L.milestoneLabel || L.specialLabel ? "var(--cw-rose)" : L.holidayName ? "var(--cw-accent)" : L.solarTerm ? "var(--cw-sage)" : "var(--cw-ink-3)";
            return /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: `cw-cal-cell${De ? " is-today" : ""}${xt ? " is-selected" : ""}`,
                onClick: () => {
                  A(L.date), $ || R(!0);
                },
                children: [
                  /* @__PURE__ */ l.jsxs("div", { className: "cw-cal-cell-top", children: [
                    /* @__PURE__ */ l.jsx("span", { className: "cw-cal-daynum", children: Dt }),
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "inline-flex", alignItems: "center", gap: 3 }, children: [
                      L.weather && /* @__PURE__ */ l.jsx(
                        "span",
                        {
                          className: "cw-cal-weather-mini",
                          title: `${L.weather.city} ${L.weather.text} ${L.weather.minTemp}~${L.weather.maxTemp}℃${L.weather.isForecast ? "（预报）" : ""}`,
                          children: /* @__PURE__ */ l.jsx(Zu, { code: L.weather.code, size: 11 })
                        }
                      ),
                      L.statutoryType && /* @__PURE__ */ l.jsx(
                        "span",
                        {
                          className: `cw-cal-badge ${L.statutoryType === "off" ? "is-off" : "is-work"}`,
                          title: L.statutoryName || (L.statutoryType === "off" ? "法定放假" : "调休补班"),
                          children: L.statutoryType === "off" ? "休" : "班"
                        }
                      )
                    ] })
                  ] }),
                  sa && /* @__PURE__ */ l.jsx(
                    "div",
                    {
                      className: "cw-cal-sublabel",
                      style: { color: lt },
                      title: [L.milestoneLabel, L.specialLabel, L.holidayName, L.solarTerm, L.lunarFull].filter(Boolean).join(" · "),
                      children: sa
                    }
                  ),
                  L.dayTypeName && /* @__PURE__ */ l.jsx("div", { className: "cw-cal-daytype", title: L.dayTypeName, children: L.dayTypeName }),
                  /* @__PURE__ */ l.jsxs("div", { className: "cw-cal-dots", children: [
                    L.actualCount > 0 && /* @__PURE__ */ l.jsx(
                      "span",
                      {
                        className: "cw-cal-dot",
                        style: { background: "var(--cw-sage)" },
                        title: `实录 ${L.actualCount} 条`
                      }
                    ),
                    L.memoryCount > 0 && /* @__PURE__ */ l.jsx(
                      "span",
                      {
                        className: "cw-cal-dot",
                        style: { background: Qt || "var(--cw-plum)" },
                        title: `记忆 ${L.memoryCount} 条${L.dominantEmotion ? `（${L.dominantEmotion}）` : ""}`
                      }
                    ),
                    L.journalCount > 0 && /* @__PURE__ */ l.jsx(
                      "span",
                      {
                        className: "cw-cal-dot",
                        style: { background: "var(--cw-amber)" },
                        title: `手记 ${L.journalCount} 篇`
                      }
                    ),
                    (L.todoDueCount > 0 || L.milestoneCount > 0) && /* @__PURE__ */ l.jsx(
                      "span",
                      {
                        className: "cw-cal-dot",
                        style: { background: "var(--cw-rose)" },
                        title: `${L.milestoneCount > 0 ? `纪念卡片 ${L.milestoneCount} 张 ` : ""}${L.todoDueCount > 0 ? `到期待办 ${L.todoDueCount} 条` : ""}`
                      }
                    )
                  ] })
                ]
              },
              L.date
            );
          })
        ] })
      ] }),
      $ && /* @__PURE__ */ l.jsxs("aside", { className: "cw-cal-detail", children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("div", { children: [
            /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600, fontSize: 15.5 }, children: Cn(H) }),
            /* @__PURE__ */ l.jsxs("div", { className: "cw-time", children: [
              H,
              w?.lunarFull ? ` · 农历${w.lunarFull}` : "",
              w?.solarTerm ? ` · ${w.solarTerm}` : ""
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm is-ghost",
                disabled: tt,
                onClick: () => void $e(),
                title: `让${M}重新规划这一天`,
                children: [
                  /* @__PURE__ */ l.jsx(ro, { size: 13 }),
                  " 规划"
                ]
              }
            ),
            /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm",
                onClick: () => d("schedule", { date: H }),
                children: "去日程"
              }
            )
          ] })
        ] }),
        w && (w.specialLabel || w.holidayName || w.statutoryType) && /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
          w.statutoryType && /* @__PURE__ */ l.jsxs("span", { className: `cw-pill ${w.statutoryType === "off" ? "tone-ok" : "tone-warn"}`, children: [
            w.statutoryType === "off" ? "休" : "班",
            " · ",
            w.statutoryName || (w.statutoryType === "off" ? "法定假日" : "调休补班")
          ] }),
          w.specialLabel && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-danger", children: w.specialLabel }),
          w.holidayName && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: w.holidayName })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: "点击各小节标题可单独折叠" }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
            /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => fe(!0), children: "全部展开" }),
            /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => fe(!1), children: "全部收起" })
          ] })
        ] }),
        P && !w ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "28px 12px" }, children: "正在翻开这一天…" }) : w && /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
          /* @__PURE__ */ l.jsxs("form", { onSubmit: (L) => void _e(L), style: { display: "flex", gap: 6 }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: `给 ${H.slice(5)} 记一条待办…`,
                value: le,
                onChange: (L) => J(L.target.value)
              }
            ),
            /* @__PURE__ */ l.jsx("button", { type: "submit", className: "cw-btn is-sm is-primary", disabled: !le.trim(), children: /* @__PURE__ */ l.jsx(qt, { size: 13 }) })
          ] }),
          /* @__PURE__ */ l.jsx(
            Ga,
            {
              compact: !0,
              title: w.weather?.isForecast ? "明日天气预报" : "当日天气与变化",
              icon: /* @__PURE__ */ l.jsx(Zu, { code: w.weather?.dominantCode ?? 2, size: 13 }),
              count: w.weather ? `${w.weather.dominantText} ${w.weather.minTemp}~${w.weather.maxTemp}℃` : "无记录",
              open: ue("weather"),
              onToggle: (L) => W((De) => ({ ...De, weather: L })),
              children: w.weather ? /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 8 }, children: [
                /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 13 }, children: [
                  /* @__PURE__ */ l.jsxs("span", { children: [
                    /* @__PURE__ */ l.jsx("b", { children: w.weather.city }),
                    " · ",
                    w.weather.dominantText,
                    w.weather.latestTemp !== void 0 && !w.weather.isForecast ? `（最新 ${w.weather.latestTemp}℃）` : ""
                  ] }),
                  /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-accent", children: [
                    w.weather.minTemp,
                    "℃ ~ ",
                    w.weather.maxTemp,
                    "℃",
                    typeof w.weather.precipProb == "number" ? ` · 降水 ${w.weather.precipProb}%` : ""
                  ] })
                ] }),
                w.weather.changes.length > 0 && /* @__PURE__ */ l.jsx("div", { className: "cw-weather-timeline", children: w.weather.changes.map((L, De) => /* @__PURE__ */ l.jsxs("span", { className: "cw-weather-node", children: [
                  /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: L.hm }),
                  /* @__PURE__ */ l.jsx(Zu, { code: L.code, size: 11 }),
                  /* @__PURE__ */ l.jsxs("span", { children: [
                    L.text,
                    " ",
                    L.temp,
                    "℃"
                  ] })
                ] }, `${L.hm}-${De}`)) })
              ] }) : /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "这一天没有留存天气记录（在配置中心开启天气并填好城市后会自动按天归档）。" })
            }
          ),
          /* @__PURE__ */ l.jsxs(
            Ga,
            {
              compact: !0,
              title: "纪念卡片",
              icon: /* @__PURE__ */ l.jsx(_i, { size: 13 }),
              count: w.milestones.length,
              open: ue("milestones"),
              onToggle: (L) => W((De) => ({ ...De, milestones: L })),
              actions: /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4 }, children: [
                /* @__PURE__ */ l.jsxs(
                  "button",
                  {
                    type: "button",
                    className: "cw-btn is-sm is-ghost",
                    onClick: () => {
                      Ce((L) => !L), W((L) => ({ ...L, milestones: !0 }));
                    },
                    children: [
                      /* @__PURE__ */ l.jsx(qt, { size: 12 }),
                      " 写一张"
                    ]
                  }
                ),
                /* @__PURE__ */ l.jsxs(
                  "button",
                  {
                    type: "button",
                    className: "cw-btn is-sm is-ghost",
                    disabled: tt,
                    onClick: () => void Me({}),
                    title: `邀请${M}为这一天写一张纪念卡片`,
                    children: [
                      /* @__PURE__ */ l.jsx(ol, { size: 12 }),
                      " 邀请她写"
                    ]
                  }
                )
              ] }),
              children: [
                je && /* @__PURE__ */ l.jsxs(
                  "form",
                  {
                    onSubmit: (L) => void We(L),
                    className: "cw-stack-sm",
                    style: {
                      padding: 10,
                      borderRadius: "var(--cw-radius-sm)",
                      background: "var(--cw-surface-muted)",
                      border: "1px solid var(--cw-border)",
                      marginBottom: 8
                    },
                    children: [
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          placeholder: "纪念卡片标题，例如：一起熬夜打磨工作台…",
                          value: Se,
                          onChange: (L) => z(L.target.value),
                          required: !0
                        }
                      ),
                      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: [
                        /* @__PURE__ */ l.jsxs(
                          "select",
                          {
                            className: "cw-select",
                            style: { flex: 1, minWidth: 110 },
                            value: ie,
                            onChange: (L) => {
                              const De = L.target.value;
                              q(De), we(De === "anniversary");
                            },
                            children: [
                              /* @__PURE__ */ l.jsx("option", { value: "moment", children: "纪念卡片" }),
                              /* @__PURE__ */ l.jsx("option", { value: "anniversary", children: "每年纪念日" }),
                              /* @__PURE__ */ l.jsx("option", { value: "countdown", children: "倒数日" })
                            ]
                          }
                        ),
                        /* @__PURE__ */ l.jsxs(
                          "select",
                          {
                            className: "cw-select",
                            style: { flex: 1, minWidth: 100 },
                            value: Z,
                            onChange: (L) => ke(L.target.value),
                            children: [
                              /* @__PURE__ */ l.jsx("option", { value: "rose", children: "玫瑰火漆" }),
                              /* @__PURE__ */ l.jsx("option", { value: "amber", children: "琥珀暖灯" }),
                              /* @__PURE__ */ l.jsx("option", { value: "sage", children: "青苔手账" }),
                              /* @__PURE__ */ l.jsx("option", { value: "plum", children: "丁香夜读" })
                            ]
                          }
                        )
                      ] }),
                      /* @__PURE__ */ l.jsx(
                        "textarea",
                        {
                          className: "cw-textarea",
                          rows: 2,
                          placeholder: "写下你的寄语（可选）…",
                          value: Be,
                          onChange: (L) => Oe(L.target.value)
                        }
                      ),
                      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
                        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 10, fontSize: 12, color: "var(--cw-ink-2)" }, children: [
                          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }, children: [
                            /* @__PURE__ */ l.jsx("input", { type: "checkbox", checked: oe, onChange: (L) => we(L.target.checked) }),
                            "每年循环"
                          ] }),
                          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }, children: [
                            /* @__PURE__ */ l.jsx("input", { type: "checkbox", checked: Qe, onChange: (L) => Ze(L.target.checked) }),
                            "记入记忆"
                          ] })
                        ] }),
                        /* @__PURE__ */ l.jsx("button", { type: "submit", className: "cw-btn is-sm is-primary", disabled: tt || !Se.trim(), children: "保存卡片" })
                      ] })
                    ]
                  }
                ),
                w.milestones.length === 0 ? /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "这一天还没有纪念卡片。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 8 }, children: w.milestones.map((L) => /* @__PURE__ */ l.jsxs("div", { className: `cw-milestone-card is-compact tone-${L.theme}`, children: [
                  /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }, children: [
                    /* @__PURE__ */ l.jsx("b", { style: { fontSize: 13.5 }, children: L.occurrenceLabel || L.title }),
                    /* @__PURE__ */ l.jsxs(
                      "button",
                      {
                        type: "button",
                        className: "cw-btn is-sm is-ghost",
                        disabled: tt,
                        onClick: () => void Me({ cardId: L.id, title: L.title }),
                        children: [
                          /* @__PURE__ */ l.jsx(ol, { size: 11 }),
                          " ",
                          L.companionNote ? "请她续写" : "请她补一句"
                        ]
                      }
                    )
                  ] }),
                  L.userNote && /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-note", children: [
                    /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-note-label", children: [
                      /* @__PURE__ */ l.jsx(Mi, { size: 10 }),
                      " 你的寄语"
                    ] }),
                    /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5 }, children: L.userNote })
                  ] }),
                  L.companionNote && /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-note is-companion", children: [
                    /* @__PURE__ */ l.jsxs("div", { className: "cw-milestone-note-label", children: [
                      /* @__PURE__ */ l.jsx(ja, { size: 10 }),
                      " ",
                      M,
                      "的寄语",
                      L.companionMood ? ` · ${L.companionMood}` : ""
                    ] }),
                    /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5 }, children: L.companionNote })
                  ] })
                ] }, L.id)) })
              ]
            }
          ),
          /* @__PURE__ */ l.jsx(
            Ga,
            {
              compact: !0,
              title: "当日待办与约定",
              icon: /* @__PURE__ */ l.jsx(Ly, { size: 13 }),
              count: w.todos.length,
              open: ue("todos"),
              onToggle: (L) => W((De) => ({ ...De, todos: L })),
              children: w.todos.length === 0 ? /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "这一天没有到期待办或约定。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 6 }, children: w.todos.map((L) => /* @__PURE__ */ l.jsxs(
                "div",
                {
                  style: {
                    padding: "8px 10px",
                    borderRadius: "var(--cw-radius-sm)",
                    background: "var(--cw-surface-muted)",
                    border: "1px solid var(--cw-border)",
                    fontSize: 13
                  },
                  children: [
                    /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", style: { marginRight: 6 }, children: L.track === "promise" ? "约定" : L.track === "whisper" ? "小事" : "待办" }),
                    /* @__PURE__ */ l.jsx("span", { style: { textDecoration: L.status === "done" ? "line-through" : void 0 }, children: L.text })
                  ]
                },
                L.id
              )) })
            }
          ),
          /* @__PURE__ */ l.jsx(
            Ga,
            {
              compact: !0,
              title: "真实发生过",
              icon: /* @__PURE__ */ l.jsx(bn, { size: 13 }),
              count: w.actual.done.length,
              open: ue("actual"),
              onToggle: (L) => W((De) => ({ ...De, actual: L })),
              children: w.actual.done.length === 0 ? /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "这一天没有记录实录。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 6 }, children: w.actual.done.map((L) => /* @__PURE__ */ l.jsxs(
                "div",
                {
                  style: {
                    padding: "8px 10px",
                    borderRadius: "var(--cw-radius-sm)",
                    background: "var(--cw-surface-muted)",
                    border: "1px solid var(--cw-border)",
                    fontSize: 13
                  },
                  children: [
                    /* @__PURE__ */ l.jsx("span", { className: "cw-time", style: { marginRight: 7 }, children: L.hm }),
                    /* @__PURE__ */ l.jsx("b", { children: L.activity }),
                    L.note && /* @__PURE__ */ l.jsx("div", { style: { color: "var(--cw-ink-2)", marginTop: 2 }, children: L.note })
                  ]
                },
                L.id
              )) })
            }
          ),
          /* @__PURE__ */ l.jsx(
            Ga,
            {
              compact: !0,
              title: `当日计划${w.plan ? `（${w.plan.dayType.name}）` : ""}`,
              icon: /* @__PURE__ */ l.jsx(ja, { size: 13 }),
              count: w.plan?.items.length ?? 0,
              open: ue("plan"),
              onToggle: (L) => W((De) => ({ ...De, plan: L })),
              children: !w.plan || w.plan.items.length === 0 ? /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "这一天还没有分段日程。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 5 }, children: w.plan.items.map((L, De) => /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12.5, color: "var(--cw-ink-2)" }, children: [
                /* @__PURE__ */ l.jsxs("span", { className: "cw-time", style: { marginRight: 6 }, children: [
                  L.start,
                  "–",
                  L.end
                ] }),
                /* @__PURE__ */ l.jsx("b", { children: L.activity }),
                L.location ? ` · ${L.location}` : ""
              ] }, De)) })
            }
          ),
          /* @__PURE__ */ l.jsx(
            Ga,
            {
              compact: !0,
              title: "当日生活手记",
              icon: /* @__PURE__ */ l.jsx(po, { size: 13 }),
              count: w.journal.length,
              open: ue("journal"),
              onToggle: (L) => W((De) => ({ ...De, journal: L })),
              children: w.journal.length === 0 ? /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "这一天没有写生活手记。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 6 }, children: w.journal.map((L, De) => /* @__PURE__ */ l.jsxs(
                "div",
                {
                  style: {
                    padding: "10px 12px",
                    borderRadius: "var(--cw-radius-sm)",
                    background: "var(--cw-surface-muted)",
                    border: "1px solid var(--cw-border)"
                  },
                  children: [
                    /* @__PURE__ */ l.jsxs("div", { className: "cw-time", style: { marginBottom: 4 }, children: [
                      zi(L.ts),
                      " · ",
                      L.kind
                    ] }),
                    /* @__PURE__ */ l.jsx("p", { className: "cw-prose", style: { fontSize: 13 }, children: L.text })
                  ]
                },
                De
              )) })
            }
          ),
          /* @__PURE__ */ l.jsx(
            Ga,
            {
              compact: !0,
              title: "当日记忆",
              icon: /* @__PURE__ */ l.jsx(ja, { size: 13 }),
              count: w.memories.length,
              open: ue("memories"),
              onToggle: (L) => W((De) => ({ ...De, memories: L })),
              children: w.memories.length === 0 ? /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "这一天没有写入长期记忆。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 8 }, children: w.memories.map((L) => /* @__PURE__ */ l.jsx(jn, { record: L, compact: !0 }, L.id)) })
            }
          )
        ] })
      ] })
    ] })
  ] });
}
function gw({ ctx: c, dashboard: r, loadingDashboard: d, refreshDashboard: u, petDisplayName: p }) {
  const y = p || "她", [U, M] = f.useState("全部"), [j, b] = f.useState(""), [N, v] = f.useState(1), [S, H] = f.useState(10), [A, x] = f.useState({}), [g, w] = f.useState(""), [Q, G] = f.useState(!1), [O, P] = f.useState(
    r?.journalConfig?.reminderEnabled ?? !1
  ), [ae, _] = f.useState(
    r?.journalConfig?.reminderTime || "22:00"
  ), [ee, ge] = f.useState(
    r?.journalConfig?.reminderPrompt || ""
  ), [xe, ze] = f.useState(r?.journalConfig?.maxChars ?? 600), [ne, le] = f.useState(r?.journalConfig?.contextChars ?? 160), [J, Y] = f.useState(!1), [h, $] = f.useState(""), [R, ce] = f.useState("");
  f.useEffect(() => {
    let oe = !0;
    return (async () => {
      try {
        const Qe = await c.invoke("life_journal_config");
        if (!oe || c.signal.aborted) return;
        P(Qe.reminderEnabled), _(Qe.reminderTime || "22:00"), ge(Qe.reminderPrompt || ""), ze(Qe.maxChars), le(Qe.contextChars);
      } catch {
      }
    })(), () => {
      oe = !1;
    };
  }, [c]);
  const W = r?.journal ?? [], je = f.useMemo(() => {
    const oe = /* @__PURE__ */ new Map();
    for (const we of W) {
      const Qe = we.kind || "日常";
      oe.set(Qe, (oe.get(Qe) || 0) + 1);
    }
    return Array.from(oe.entries()).sort((we, Qe) => Qe[1] - we[1]);
  }, [W]), Ce = f.useMemo(() => {
    const oe = j.trim().toLowerCase();
    return W.filter((we) => !(U !== "全部" && (we.kind || "日常") !== U || oe && !`${we.kind} ${we.text}`.toLowerCase().includes(oe))).slice().sort((we, Qe) => Date.parse(Qe.ts) - Date.parse(we.ts));
  }, [W, U, j]), Se = f.useMemo(() => {
    const oe = /* @__PURE__ */ new Map();
    for (const we of Ce) {
      const Qe = Cl(we.ts), Ze = oe.get(Qe) ?? [];
      Ze.push(we), oe.set(Qe, Ze);
    }
    return Array.from(oe.entries());
  }, [Ce]), z = Math.max(1, Math.ceil(Se.length / S)), ie = Math.min(N, z), q = f.useMemo(() => {
    const oe = (ie - 1) * S;
    return Se.slice(oe, oe + S);
  }, [Se, ie, S]), Z = (oe, we) => oe in A ? A[oe] : we < 3, ke = (oe) => {
    x((we) => {
      const Qe = { ...we };
      for (const [Ze] of q) Qe[Ze] = oe;
      return Qe;
    });
  }, Be = async (oe) => {
    oe.preventDefault(), G(!0), ce(""), $("");
    try {
      const we = await c.invoke("life_request_journal", [{
        prompt: g.trim()
      }]);
      we.delivered ? (w(""), $(`已邀请${y}为 ${we.date} 写一篇生活手记，写完后点击右上角刷新即可查看。`)) : ce(`邀请未能送达${y}（宿主未确认投递），请检查实例是否在线后重试。`);
    } catch (we) {
      ce(qe(we));
    } finally {
      G(!1);
    }
  }, Oe = async (oe) => {
    oe.preventDefault(), Y(!0), ce(""), $("");
    try {
      const we = await c.invoke("life_journal_config", [{
        reminderEnabled: O,
        reminderTime: ae,
        reminderPrompt: ee.trim(),
        maxChars: xe,
        contextChars: ne
      }]);
      P(we.reminderEnabled), _(we.reminderTime), ge(we.reminderPrompt), ze(we.maxChars), le(we.contextChars), $("生活手记的定时提醒与字数设置已保存并生效。"), await u();
    } catch (we) {
      ce(qe(we));
    } finally {
      Y(!1);
    }
  };
  return !r && d ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在翻开生活手记…" }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    R && /* @__PURE__ */ l.jsx("div", { className: "cw-banner is-error", children: R }),
    h && /* @__PURE__ */ l.jsx("div", { className: "cw-banner", children: h }),
    /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", children: [
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 2 }, children: [
          /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
            /* @__PURE__ */ l.jsx(ol, { size: 14 }),
            " 邀请",
            y,
            "写手记"
          ] }),
          /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-accent", children: [
            "单篇上限 ",
            xe,
            " 字"
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("form", { onSubmit: (oe) => void Be(oe), className: "cw-stack-sm", children: [
          /* @__PURE__ */ l.jsx(
            "textarea",
            {
              className: "cw-textarea",
              rows: 2,
              maxLength: 200,
              placeholder: `可选：给${y}一点主题或方向提示（如「写写今天折腾日历的心情」），留空则由她自由发挥…`,
              value: g,
              onChange: (oe) => w(oe.target.value)
            }
          ),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "会自动带上今日实录、记忆、天气与节日素材" }),
            /* @__PURE__ */ l.jsxs("button", { type: "submit", className: "cw-btn is-sm is-primary", disabled: Q, children: [
              /* @__PURE__ */ l.jsx(ol, { size: 13 }),
              " ",
              Q ? "发送中…" : "邀请写一篇"
            ] })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 2 }, children: [
          /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
            /* @__PURE__ */ l.jsx(u1, { size: 14 }),
            " 定时提醒与字数设置"
          ] }),
          /* @__PURE__ */ l.jsx("span", { className: `cw-pill ${O ? "tone-ok" : ""}`, children: O ? `每天 ${ae}` : "定时已关" })
        ] }),
        /* @__PURE__ */ l.jsxs("form", { onSubmit: (oe) => void Oe(oe), className: "cw-stack-sm", children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }, children: [
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "checkbox",
                  checked: O,
                  onChange: (oe) => P(oe.target.checked)
                }
              ),
              /* @__PURE__ */ l.jsx("span", { children: "每日定时轻唤写手记（当天已写则自动跳过）" })
            ] }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "time",
                className: "cw-input",
                style: { width: 112 },
                value: ae,
                onChange: (oe) => _(oe.target.value)
              }
            )
          ] }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              maxLength: 200,
              placeholder: "可选：定时提醒时的默认提示词（留空则让她自由发挥）…",
              value: ee,
              onChange: (oe) => ge(oe.target.value)
            }
          ),
          /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", style: { gap: 8 }, children: [
            /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
              /* @__PURE__ */ l.jsxs("span", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
                /* @__PURE__ */ l.jsx(Ei, { size: 11 }),
                " 单篇字数上限（80–2000）"
              ] }),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "number",
                  className: "cw-input",
                  min: 80,
                  max: 2e3,
                  step: 20,
                  value: xe,
                  onChange: (oe) => ze(Number(oe.target.value) || 600)
                }
              )
            ] }),
            /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
              /* @__PURE__ */ l.jsx("span", { children: "上下文预览字数（40–800）" }),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "number",
                  className: "cw-input",
                  min: 40,
                  max: 800,
                  step: 20,
                  value: ne,
                  onChange: (oe) => le(Number(oe.target.value) || 160)
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ l.jsx("div", { style: { display: "flex", justifyContent: "flex-end" }, children: /* @__PURE__ */ l.jsxs("button", { type: "submit", className: "cw-btn is-sm is-primary", disabled: J, children: [
            /* @__PURE__ */ l.jsx(wa, { size: 13 }),
            " ",
            J ? "保存中…" : "保存设置"
          ] }) })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-strip", style: { justifyContent: "space-between", alignItems: "center" }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 22, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: W.length }),
          /* @__PURE__ */ l.jsx("span", { children: "篇生活手记" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: Se.length }),
          /* @__PURE__ */ l.jsx("span", { children: "个记录日期" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: je.length }),
          /* @__PURE__ */ l.jsx("span", { children: "种主题" })
        ] })
      ] }),
      q.length > 0 && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
        /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => ke(!0), children: "展开本页全部" }),
        /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => ke(!1), children: "收起本页全部" })
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }, children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-search-wrap", children: [
        /* @__PURE__ */ l.jsx("span", { className: "cw-search-icon", children: /* @__PURE__ */ l.jsx(Sl, { size: 15 }) }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "search",
            className: "cw-input has-icon",
            placeholder: "在手记中搜索关键词…",
            value: j,
            onChange: (oe) => {
              b(oe.target.value), v(1);
            }
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: `cw-chip${U === "全部" ? " is-active" : ""}`,
            onClick: () => {
              M("全部"), v(1);
            },
            children: [
              "全部 ",
              /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: W.length })
            ]
          }
        ),
        je.map(([oe, we]) => /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: `cw-chip${U === oe ? " is-active" : ""}`,
            onClick: () => {
              M(oe), v(1);
            },
            children: [
              oe,
              " ",
              /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: we })
            ]
          },
          oe
        ))
      ] })
    ] }),
    Se.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: W.length === 0 ? "还没有生活手记；可以点上方「邀请写一篇」，或等她闲下来自然记下。" : "没有找到符合筛选条件的手记。" }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
      q.map(([oe, we], Qe) => {
        const Ze = Z(oe, Qe);
        return /* @__PURE__ */ l.jsx(
          Ga,
          {
            title: Cn(oe),
            icon: /* @__PURE__ */ l.jsx(po, { size: 14 }),
            count: `${we.length} 篇`,
            open: Ze,
            onToggle: (tt) => x((it) => ({ ...it, [oe]: tt })),
            children: /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: we.map((tt, it) => /* @__PURE__ */ l.jsxs("article", { className: "cw-card", children: [
              /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", children: [
                /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: zi(tt.ts) }),
                /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: tt.kind || "日常" }),
                /* @__PURE__ */ l.jsxs("span", { className: "cw-time", style: { marginLeft: "auto" }, children: [
                  tt.text.length,
                  " 字"
                ] })
              ] }),
              /* @__PURE__ */ l.jsx("p", { className: "cw-prose", children: tt.text })
            ] }, `${tt.ts}-${it}`)) })
          },
          oe
        );
      }),
      /* @__PURE__ */ l.jsx(
        Ai,
        {
          page: ie,
          pageSize: S,
          totalItems: Se.length,
          unitLabel: "天",
          pageSizeOptions: [5, 10, 20],
          onPageChange: (oe) => v(oe),
          onPageSizeChange: (oe) => {
            H(oe), v(1);
          }
        }
      )
    ] })
  ] });
}
function vw(c) {
  const r = +this._x.call(null, c), d = +this._y.call(null, c);
  return Wy(this.cover(r, d), r, d, c);
}
function Wy(c, r, d, u) {
  if (isNaN(r) || isNaN(d)) return c;
  var p, y = c._root, U = { data: u }, M = c._x0, j = c._y0, b = c._x1, N = c._y1, v, S, H, A, x, g, w, Q;
  if (!y) return c._root = U, c;
  for (; y.length; )
    if ((x = r >= (v = (M + b) / 2)) ? M = v : b = v, (g = d >= (S = (j + N) / 2)) ? j = S : N = S, p = y, !(y = y[w = g << 1 | x])) return p[w] = U, c;
  if (H = +c._x.call(null, y.data), A = +c._y.call(null, y.data), r === H && d === A) return U.next = y, p ? p[w] = U : c._root = U, c;
  do
    p = p ? p[w] = new Array(4) : c._root = new Array(4), (x = r >= (v = (M + b) / 2)) ? M = v : b = v, (g = d >= (S = (j + N) / 2)) ? j = S : N = S;
  while ((w = g << 1 | x) === (Q = (A >= S) << 1 | H >= v));
  return p[Q] = y, p[w] = U, c;
}
function xw(c) {
  Array.isArray(c) || (c = Array.from(c));
  const r = c.length, d = new Float64Array(r), u = new Float64Array(r);
  let p = 1 / 0, y = p, U = -p, M = U;
  for (let j = 0, b, N, v; j < r; ++j) {
    if (isNaN(N = +this._x.call(null, b = c[j])) || isNaN(v = +this._y.call(null, b))) {
      d[j] = NaN;
      continue;
    }
    d[j] = N, u[j] = v, N < p && (p = N), N > U && (U = N), v < y && (y = v), v > M && (M = v);
  }
  if (p > U || y > M) return this;
  this.cover(p, y).cover(U, M);
  for (let j = 0; j < r; ++j)
    Wy(this, d[j], u[j], c[j]);
  return this;
}
function ww(c, r) {
  if (isNaN(c = +c) || isNaN(r = +r)) return this;
  var d = this._x0, u = this._y0, p = this._x1, y = this._y1;
  if (isNaN(d))
    p = (d = Math.floor(c)) + 1, y = (u = Math.floor(r)) + 1;
  else {
    for (var U = p - d || 1, M = this._root, j, b; d > c || c >= p || u > r || r >= y; )
      switch (b = (r < u) << 1 | c < d, j = new Array(4), j[b] = M, M = j, U *= 2, b) {
        case 0:
          p = d + U, y = u + U;
          break;
        case 1:
          d = p - U, y = u + U;
          break;
        case 2:
          p = d + U, u = y - U;
          break;
        case 3:
          d = p - U, u = y - U;
          break;
      }
    this._root && this._root.length && (this._root = M);
  }
  return this._x0 = d, this._y0 = u, this._x1 = p, this._y1 = y, this;
}
function jw() {
  var c = [];
  return this.visit(function(r) {
    if (!r.length) do
      c.push(r.data);
    while (r = r.next);
  }), c;
}
function bw(c) {
  return arguments.length ? this.cover(+c[0][0], +c[0][1]).cover(+c[1][0], +c[1][1]) : isNaN(this._x0) ? void 0 : [[this._x0, this._y0], [this._x1, this._y1]];
}
function fa(c, r, d, u, p) {
  this.node = c, this.x0 = r, this.y0 = d, this.x1 = u, this.y1 = p;
}
function Nw(c, r, d) {
  var u, p = this._x0, y = this._y0, U, M, j, b, N = this._x1, v = this._y1, S = [], H = this._root, A, x;
  for (H && S.push(new fa(H, p, y, N, v)), d == null ? d = 1 / 0 : (p = c - d, y = r - d, N = c + d, v = r + d, d *= d); A = S.pop(); )
    if (!(!(H = A.node) || (U = A.x0) > N || (M = A.y0) > v || (j = A.x1) < p || (b = A.y1) < y))
      if (H.length) {
        var g = (U + j) / 2, w = (M + b) / 2;
        S.push(
          new fa(H[3], g, w, j, b),
          new fa(H[2], U, w, g, b),
          new fa(H[1], g, M, j, w),
          new fa(H[0], U, M, g, w)
        ), (x = (r >= w) << 1 | c >= g) && (A = S[S.length - 1], S[S.length - 1] = S[S.length - 1 - x], S[S.length - 1 - x] = A);
      } else {
        var Q = c - +this._x.call(null, H.data), G = r - +this._y.call(null, H.data), O = Q * Q + G * G;
        if (O < d) {
          var P = Math.sqrt(d = O);
          p = c - P, y = r - P, N = c + P, v = r + P, u = H.data;
        }
      }
  return u;
}
function Sw(c) {
  if (isNaN(N = +this._x.call(null, c)) || isNaN(v = +this._y.call(null, c))) return this;
  var r, d = this._root, u, p, y, U = this._x0, M = this._y0, j = this._x1, b = this._y1, N, v, S, H, A, x, g, w;
  if (!d) return this;
  if (d.length) for (; ; ) {
    if ((A = N >= (S = (U + j) / 2)) ? U = S : j = S, (x = v >= (H = (M + b) / 2)) ? M = H : b = H, r = d, !(d = d[g = x << 1 | A])) return this;
    if (!d.length) break;
    (r[g + 1 & 3] || r[g + 2 & 3] || r[g + 3 & 3]) && (u = r, w = g);
  }
  for (; d.data !== c; ) if (p = d, !(d = d.next)) return this;
  return (y = d.next) && delete d.next, p ? (y ? p.next = y : delete p.next, this) : r ? (y ? r[g] = y : delete r[g], (d = r[0] || r[1] || r[2] || r[3]) && d === (r[3] || r[2] || r[1] || r[0]) && !d.length && (u ? u[w] = d : this._root = d), this) : (this._root = y, this);
}
function Cw(c) {
  for (var r = 0, d = c.length; r < d; ++r) this.remove(c[r]);
  return this;
}
function kw() {
  return this._root;
}
function zw() {
  var c = 0;
  return this.visit(function(r) {
    if (!r.length) do
      ++c;
    while (r = r.next);
  }), c;
}
function _w(c) {
  var r = [], d, u = this._root, p, y, U, M, j;
  for (u && r.push(new fa(u, this._x0, this._y0, this._x1, this._y1)); d = r.pop(); )
    if (!c(u = d.node, y = d.x0, U = d.y0, M = d.x1, j = d.y1) && u.length) {
      var b = (y + M) / 2, N = (U + j) / 2;
      (p = u[3]) && r.push(new fa(p, b, N, M, j)), (p = u[2]) && r.push(new fa(p, y, N, b, j)), (p = u[1]) && r.push(new fa(p, b, U, M, N)), (p = u[0]) && r.push(new fa(p, y, U, b, N));
    }
  return this;
}
function Tw(c) {
  var r = [], d = [], u;
  for (this._root && r.push(new fa(this._root, this._x0, this._y0, this._x1, this._y1)); u = r.pop(); ) {
    var p = u.node;
    if (p.length) {
      var y, U = u.x0, M = u.y0, j = u.x1, b = u.y1, N = (U + j) / 2, v = (M + b) / 2;
      (y = p[0]) && r.push(new fa(y, U, M, N, v)), (y = p[1]) && r.push(new fa(y, N, M, j, v)), (y = p[2]) && r.push(new fa(y, U, v, N, b)), (y = p[3]) && r.push(new fa(y, N, v, j, b));
    }
    d.push(u);
  }
  for (; u = d.pop(); )
    c(u.node, u.x0, u.y0, u.x1, u.y1);
  return this;
}
function Mw(c) {
  return c[0];
}
function Ew(c) {
  return arguments.length ? (this._x = c, this) : this._x;
}
function Aw(c) {
  return c[1];
}
function Ow(c) {
  return arguments.length ? (this._y = c, this) : this._y;
}
function vd(c, r, d) {
  var u = new xd(r ?? Mw, d ?? Aw, NaN, NaN, NaN, NaN);
  return c == null ? u : u.addAll(c);
}
function xd(c, r, d, u, p, y) {
  this._x = c, this._y = r, this._x0 = d, this._y0 = u, this._x1 = p, this._y1 = y, this._root = void 0;
}
function ty(c) {
  for (var r = { data: c.data }, d = r; c = c.next; ) d = d.next = { data: c.data };
  return r;
}
var ma = vd.prototype = xd.prototype;
ma.copy = function() {
  var c = new xd(this._x, this._y, this._x0, this._y0, this._x1, this._y1), r = this._root, d, u;
  if (!r) return c;
  if (!r.length) return c._root = ty(r), c;
  for (d = [{ source: r, target: c._root = new Array(4) }]; r = d.pop(); )
    for (var p = 0; p < 4; ++p)
      (u = r.source[p]) && (u.length ? d.push({ source: u, target: r.target[p] = new Array(4) }) : r.target[p] = ty(u));
  return c;
};
ma.add = vw;
ma.addAll = xw;
ma.cover = ww;
ma.data = jw;
ma.extent = bw;
ma.find = Nw;
ma.remove = Sw;
ma.removeAll = Cw;
ma.root = kw;
ma.size = zw;
ma.visit = _w;
ma.visitAfter = Tw;
ma.x = Ew;
ma.y = Ow;
var Dw = { value: () => {
} };
function Jy() {
  for (var c = 0, r = arguments.length, d = {}, u; c < r; ++c) {
    if (!(u = arguments[c] + "") || u in d || /[\s.]/.test(u)) throw new Error("illegal type: " + u);
    d[u] = [];
  }
  return new co(d);
}
function co(c) {
  this._ = c;
}
function Rw(c, r) {
  return c.trim().split(/^|\s+/).map(function(d) {
    var u = "", p = d.indexOf(".");
    if (p >= 0 && (u = d.slice(p + 1), d = d.slice(0, p)), d && !r.hasOwnProperty(d)) throw new Error("unknown type: " + d);
    return { type: d, name: u };
  });
}
co.prototype = Jy.prototype = {
  constructor: co,
  on: function(c, r) {
    var d = this._, u = Rw(c + "", d), p, y = -1, U = u.length;
    if (arguments.length < 2) {
      for (; ++y < U; ) if ((p = (c = u[y]).type) && (p = Uw(d[p], c.name))) return p;
      return;
    }
    if (r != null && typeof r != "function") throw new Error("invalid callback: " + r);
    for (; ++y < U; )
      if (p = (c = u[y]).type) d[p] = ay(d[p], c.name, r);
      else if (r == null) for (p in d) d[p] = ay(d[p], c.name, null);
    return this;
  },
  copy: function() {
    var c = {}, r = this._;
    for (var d in r) c[d] = r[d].slice();
    return new co(c);
  },
  call: function(c, r) {
    if ((p = arguments.length - 2) > 0) for (var d = new Array(p), u = 0, p, y; u < p; ++u) d[u] = arguments[u + 2];
    if (!this._.hasOwnProperty(c)) throw new Error("unknown type: " + c);
    for (y = this._[c], u = 0, p = y.length; u < p; ++u) y[u].value.apply(r, d);
  },
  apply: function(c, r, d) {
    if (!this._.hasOwnProperty(c)) throw new Error("unknown type: " + c);
    for (var u = this._[c], p = 0, y = u.length; p < y; ++p) u[p].value.apply(r, d);
  }
};
function Uw(c, r) {
  for (var d = 0, u = c.length, p; d < u; ++d)
    if ((p = c[d]).name === r)
      return p.value;
}
function ay(c, r, d) {
  for (var u = 0, p = c.length; u < p; ++u)
    if (c[u].name === r) {
      c[u] = Dw, c = c.slice(0, u).concat(c.slice(u + 1));
      break;
    }
  return d != null && c.push({ name: r, value: d }), c;
}
var Sn = 0, Ni = 0, ji = 0, Fy = 1e3, mo, Si, ho = 0, _s = 0, yo = 0, Ti = typeof performance == "object" && performance.now ? performance : Date, Py = typeof window == "object" && window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : function(c) {
  setTimeout(c, 17);
};
function eg() {
  return _s || (Py(qw), _s = Ti.now() + yo);
}
function qw() {
  _s = 0;
}
function nd() {
  this._call = this._time = this._next = null;
}
nd.prototype = tg.prototype = {
  constructor: nd,
  restart: function(c, r, d) {
    if (typeof c != "function") throw new TypeError("callback is not a function");
    d = (d == null ? eg() : +d) + (r == null ? 0 : +r), !this._next && Si !== this && (Si ? Si._next = this : mo = this, Si = this), this._call = c, this._time = d, id();
  },
  stop: function() {
    this._call && (this._call = null, this._time = 1 / 0, id());
  }
};
function tg(c, r, d) {
  var u = new nd();
  return u.restart(c, r, d), u;
}
function Lw() {
  eg(), ++Sn;
  for (var c = mo, r; c; )
    (r = _s - c._time) >= 0 && c._call.call(void 0, r), c = c._next;
  --Sn;
}
function ly() {
  _s = (ho = Ti.now()) + yo, Sn = Ni = 0;
  try {
    Lw();
  } finally {
    Sn = 0, Hw(), _s = 0;
  }
}
function Bw() {
  var c = Ti.now(), r = c - ho;
  r > Fy && (yo -= r, ho = c);
}
function Hw() {
  for (var c, r = mo, d, u = 1 / 0; r; )
    r._call ? (u > r._time && (u = r._time), c = r, r = r._next) : (d = r._next, r._next = null, r = c ? c._next = d : mo = d);
  Si = c, id(u);
}
function id(c) {
  if (!Sn) {
    Ni && (Ni = clearTimeout(Ni));
    var r = c - _s;
    r > 24 ? (c < 1 / 0 && (Ni = setTimeout(ly, Math.ceil(c - Ti.now() - yo) + 1)), ji && (ji = clearInterval(ji))) : (ji || (ho = Ti.now(), ji = setInterval(Bw, Fy)), Sn = 1, Py(ly));
  }
}
function $w(c, r) {
  var d, u = 1;
  c == null && (c = 0), r == null && (r = 0);
  function p() {
    var y, U = d.length, M, j = 0, b = 0;
    for (y = 0; y < U; ++y)
      M = d[y], j += M.x, b += M.y;
    for (j = (j / U - c) * u, b = (b / U - r) * u, y = 0; y < U; ++y)
      M = d[y], M.x -= j, M.y -= b;
  }
  return p.initialize = function(y) {
    d = y;
  }, p.x = function(y) {
    return arguments.length ? (c = +y, p) : c;
  }, p.y = function(y) {
    return arguments.length ? (r = +y, p) : r;
  }, p.strength = function(y) {
    return arguments.length ? (u = +y, p) : u;
  }, p;
}
function zs(c) {
  return function() {
    return c;
  };
}
function es(c) {
  return (c() - 0.5) * 1e-6;
}
function Yw(c) {
  return c.x + c.vx;
}
function Gw(c) {
  return c.y + c.vy;
}
function Qw(c) {
  var r, d, u, p = 1, y = 1;
  typeof c != "function" && (c = zs(c == null ? 1 : +c));
  function U() {
    for (var b, N = r.length, v, S, H, A, x, g, w = 0; w < y; ++w)
      for (v = vd(r, Yw, Gw).visitAfter(M), b = 0; b < N; ++b)
        S = r[b], x = d[S.index], g = x * x, H = S.x + S.vx, A = S.y + S.vy, v.visit(Q);
    function Q(G, O, P, ae, _) {
      var ee = G.data, ge = G.r, xe = x + ge;
      if (ee) {
        if (ee.index > S.index) {
          var ze = H - ee.x - ee.vx, ne = A - ee.y - ee.vy, le = ze * ze + ne * ne;
          le < xe * xe && (ze === 0 && (ze = es(u), le += ze * ze), ne === 0 && (ne = es(u), le += ne * ne), le = (xe - (le = Math.sqrt(le))) / le * p, S.vx += (ze *= le) * (xe = (ge *= ge) / (g + ge)), S.vy += (ne *= le) * xe, ee.vx -= ze * (xe = 1 - xe), ee.vy -= ne * xe);
        }
        return;
      }
      return O > H + xe || ae < H - xe || P > A + xe || _ < A - xe;
    }
  }
  function M(b) {
    if (b.data) return b.r = d[b.data.index];
    for (var N = b.r = 0; N < 4; ++N)
      b[N] && b[N].r > b.r && (b.r = b[N].r);
  }
  function j() {
    if (r) {
      var b, N = r.length, v;
      for (d = new Array(N), b = 0; b < N; ++b) v = r[b], d[v.index] = +c(v, b, r);
    }
  }
  return U.initialize = function(b, N) {
    r = b, u = N, j();
  }, U.iterations = function(b) {
    return arguments.length ? (y = +b, U) : y;
  }, U.strength = function(b) {
    return arguments.length ? (p = +b, U) : p;
  }, U.radius = function(b) {
    return arguments.length ? (c = typeof b == "function" ? b : zs(+b), j(), U) : c;
  }, U;
}
function Vw(c) {
  return c.index;
}
function sy(c, r) {
  var d = c.get(r);
  if (!d) throw new Error("node not found: " + r);
  return d;
}
function Iw(c) {
  var r = Vw, d = v, u, p = zs(30), y, U, M, j, b, N = 1;
  c == null && (c = []);
  function v(g) {
    return 1 / Math.min(M[g.source.index], M[g.target.index]);
  }
  function S(g) {
    for (var w = 0, Q = c.length; w < N; ++w)
      for (var G = 0, O, P, ae, _, ee, ge, xe; G < Q; ++G)
        O = c[G], P = O.source, ae = O.target, _ = ae.x + ae.vx - P.x - P.vx || es(b), ee = ae.y + ae.vy - P.y - P.vy || es(b), ge = Math.sqrt(_ * _ + ee * ee), ge = (ge - y[G]) / ge * g * u[G], _ *= ge, ee *= ge, ae.vx -= _ * (xe = j[G]), ae.vy -= ee * xe, P.vx += _ * (xe = 1 - xe), P.vy += ee * xe;
  }
  function H() {
    if (U) {
      var g, w = U.length, Q = c.length, G = new Map(U.map((P, ae) => [r(P, ae, U), P])), O;
      for (g = 0, M = new Array(w); g < Q; ++g)
        O = c[g], O.index = g, typeof O.source != "object" && (O.source = sy(G, O.source)), typeof O.target != "object" && (O.target = sy(G, O.target)), M[O.source.index] = (M[O.source.index] || 0) + 1, M[O.target.index] = (M[O.target.index] || 0) + 1;
      for (g = 0, j = new Array(Q); g < Q; ++g)
        O = c[g], j[g] = M[O.source.index] / (M[O.source.index] + M[O.target.index]);
      u = new Array(Q), A(), y = new Array(Q), x();
    }
  }
  function A() {
    if (U)
      for (var g = 0, w = c.length; g < w; ++g)
        u[g] = +d(c[g], g, c);
  }
  function x() {
    if (U)
      for (var g = 0, w = c.length; g < w; ++g)
        y[g] = +p(c[g], g, c);
  }
  return S.initialize = function(g, w) {
    U = g, b = w, H();
  }, S.links = function(g) {
    return arguments.length ? (c = g, H(), S) : c;
  }, S.id = function(g) {
    return arguments.length ? (r = g, S) : r;
  }, S.iterations = function(g) {
    return arguments.length ? (N = +g, S) : N;
  }, S.strength = function(g) {
    return arguments.length ? (d = typeof g == "function" ? g : zs(+g), A(), S) : d;
  }, S.distance = function(g) {
    return arguments.length ? (p = typeof g == "function" ? g : zs(+g), x(), S) : p;
  }, S;
}
const Xw = 1664525, Kw = 1013904223, ny = 4294967296;
function Zw() {
  let c = 1;
  return () => (c = (Xw * c + Kw) % ny) / ny;
}
function Ww(c) {
  return c.x;
}
function Jw(c) {
  return c.y;
}
var Fw = 10, Pw = Math.PI * (3 - Math.sqrt(5));
function ej(c) {
  var r, d = 1, u = 1e-3, p = 1 - Math.pow(u, 1 / 300), y = 0, U = 0.6, M = /* @__PURE__ */ new Map(), j = tg(v), b = Jy("tick", "end"), N = Zw();
  c == null && (c = []);
  function v() {
    S(), b.call("tick", r), d < u && (j.stop(), b.call("end", r));
  }
  function S(x) {
    var g, w = c.length, Q;
    x === void 0 && (x = 1);
    for (var G = 0; G < x; ++G)
      for (d += (y - d) * p, M.forEach(function(O) {
        O(d);
      }), g = 0; g < w; ++g)
        Q = c[g], Q.fx == null ? Q.x += Q.vx *= U : (Q.x = Q.fx, Q.vx = 0), Q.fy == null ? Q.y += Q.vy *= U : (Q.y = Q.fy, Q.vy = 0);
    return r;
  }
  function H() {
    for (var x = 0, g = c.length, w; x < g; ++x) {
      if (w = c[x], w.index = x, w.fx != null && (w.x = w.fx), w.fy != null && (w.y = w.fy), isNaN(w.x) || isNaN(w.y)) {
        var Q = Fw * Math.sqrt(0.5 + x), G = x * Pw;
        w.x = Q * Math.cos(G), w.y = Q * Math.sin(G);
      }
      (isNaN(w.vx) || isNaN(w.vy)) && (w.vx = w.vy = 0);
    }
  }
  function A(x) {
    return x.initialize && x.initialize(c, N), x;
  }
  return H(), r = {
    tick: S,
    restart: function() {
      return j.restart(v), r;
    },
    stop: function() {
      return j.stop(), r;
    },
    nodes: function(x) {
      return arguments.length ? (c = x, H(), M.forEach(A), r) : c;
    },
    alpha: function(x) {
      return arguments.length ? (d = +x, r) : d;
    },
    alphaMin: function(x) {
      return arguments.length ? (u = +x, r) : u;
    },
    alphaDecay: function(x) {
      return arguments.length ? (p = +x, r) : +p;
    },
    alphaTarget: function(x) {
      return arguments.length ? (y = +x, r) : y;
    },
    velocityDecay: function(x) {
      return arguments.length ? (U = 1 - x, r) : 1 - U;
    },
    randomSource: function(x) {
      return arguments.length ? (N = x, M.forEach(A), r) : N;
    },
    force: function(x, g) {
      return arguments.length > 1 ? (g == null ? M.delete(x) : M.set(x, A(g)), r) : M.get(x);
    },
    find: function(x, g, w) {
      var Q = 0, G = c.length, O, P, ae, _, ee;
      for (w == null ? w = 1 / 0 : w *= w, Q = 0; Q < G; ++Q)
        _ = c[Q], O = x - _.x, P = g - _.y, ae = O * O + P * P, ae < w && (ee = _, w = ae);
      return ee;
    },
    on: function(x, g) {
      return arguments.length > 1 ? (b.on(x, g), r) : b.on(x);
    }
  };
}
function tj() {
  var c, r, d, u, p = zs(-30), y, U = 1, M = 1 / 0, j = 0.81;
  function b(H) {
    var A, x = c.length, g = vd(c, Ww, Jw).visitAfter(v);
    for (u = H, A = 0; A < x; ++A) r = c[A], g.visit(S);
  }
  function N() {
    if (c) {
      var H, A = c.length, x;
      for (y = new Array(A), H = 0; H < A; ++H) x = c[H], y[x.index] = +p(x, H, c);
    }
  }
  function v(H) {
    var A = 0, x, g, w = 0, Q, G, O;
    if (H.length) {
      for (Q = G = O = 0; O < 4; ++O)
        (x = H[O]) && (g = Math.abs(x.value)) && (A += x.value, w += g, Q += g * x.x, G += g * x.y);
      H.x = Q / w, H.y = G / w;
    } else {
      x = H, x.x = x.data.x, x.y = x.data.y;
      do
        A += y[x.data.index];
      while (x = x.next);
    }
    H.value = A;
  }
  function S(H, A, x, g) {
    if (!H.value) return !0;
    var w = H.x - r.x, Q = H.y - r.y, G = g - A, O = w * w + Q * Q;
    if (G * G / j < O)
      return O < M && (w === 0 && (w = es(d), O += w * w), Q === 0 && (Q = es(d), O += Q * Q), O < U && (O = Math.sqrt(U * O)), r.vx += w * H.value * u / O, r.vy += Q * H.value * u / O), !0;
    if (H.length || O >= M) return;
    (H.data !== r || H.next) && (w === 0 && (w = es(d), O += w * w), Q === 0 && (Q = es(d), O += Q * Q), O < U && (O = Math.sqrt(U * O)));
    do
      H.data !== r && (G = y[H.data.index] * u / O, r.vx += w * G, r.vy += Q * G);
    while (H = H.next);
  }
  return b.initialize = function(H, A) {
    c = H, d = A, N();
  }, b.strength = function(H) {
    return arguments.length ? (p = typeof H == "function" ? H : zs(+H), N(), b) : p;
  }, b.distanceMin = function(H) {
    return arguments.length ? (U = H * H, b) : Math.sqrt(U);
  }, b.distanceMax = function(H) {
    return arguments.length ? (M = H * H, b) : Math.sqrt(M);
  }, b.theta = function(H) {
    return arguments.length ? (j = H * H, b) : Math.sqrt(j);
  }, b;
}
const Wu = {
  person: "var(--cw-sage)",
  self: "var(--cw-plum)",
  rule: "var(--cw-amber)",
  thread: "var(--cw-rose)",
  fact: "var(--cw-slate)",
  episode: "var(--cw-accent)"
}, aj = {
  subject: "var(--cw-accent)",
  thread: "var(--cw-rose)",
  person: "var(--cw-sage)",
  evidence: "var(--cw-plum)",
  tag: "var(--cw-amber)",
  day: "var(--cw-border-strong)"
}, lj = [
  "subject",
  "thread",
  "person",
  "evidence",
  "tag",
  "day"
];
function sj(c) {
  const r = c.replace(/\s+/g, " ").trim();
  return r.length > 14 ? `${r.slice(0, 14)}…` : r;
}
function nj({ data: c, loading: r, error: d, onReload: u }) {
  const [p, y] = f.useState("all"), [U, M] = f.useState({
    subject: !0,
    thread: !0,
    person: !0,
    evidence: !0,
    tag: !0,
    day: !0
  }), [j, b] = f.useState(null), [N, v] = f.useState(null), [S, H] = f.useState(1), [A, x] = f.useState({ x: 0, y: 0 }), [g, w] = f.useState(!1), Q = f.useRef(null), G = f.useRef({
    active: !1,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0
  }), O = f.useMemo(() => {
    if (!c) return [];
    const h = new Set(c.nodes.map((W) => W.id)), $ = /* @__PURE__ */ new Set(), R = [], ce = (W, je, Ce) => {
      if (W === je || !h.has(W) || !h.has(je)) return;
      const Se = W < je ? `${W}|${je}|${Ce}` : `${je}|${W}|${Ce}`;
      $.has(Se) || ($.add(Se), R.push({ a: W, b: je, type: Ce }));
    };
    for (const W of c.edges)
      ce(W.a, W.b, W.type);
    for (const W of c.nodes)
      for (const je of W.evidence || [])
        ce(W.id, je, "evidence");
    return R;
  }, [c]), P = f.useMemo(() => {
    const h = (c?.nodes ?? []).filter(
      (Se) => p === "all" || Se.kind === p
    ), $ = new Set(h.map((Se) => Se.id)), R = O.filter(
      (Se) => U[Se.type] && $.has(Se.a) && $.has(Se.b)
    ), ce = h.map((Se, z) => {
      const ie = z / Math.max(1, h.length) * Math.PI * 2, q = 120 + z % 5 * 35;
      return {
        id: Se.id,
        data: Se,
        radius: 6 + (Se.importance ?? 0.5) * 7 + (Se.kind === "person" || Se.kind === "rule" ? 2 : 0),
        x: Math.cos(ie) * q,
        y: Math.sin(ie) * q
      };
    }), W = new Map(ce.map((Se) => [Se.id, Se])), je = [];
    for (const Se of R) {
      const z = W.get(Se.a), ie = W.get(Se.b);
      z && ie && je.push({ source: z, target: ie, type: Se.type });
    }
    if (ce.length > 0) {
      const Se = ej(ce).force(
        "link",
        Iw(je).id((ie) => ie.id).distance((ie) => ie.type === "day" ? 92 : 64).strength((ie) => ie.type === "day" ? 0.18 : 0.55)
      ).force("charge", tj().strength(-145).distanceMax(340)).force("center", $w(0, 0)).force("collide", Qw((ie) => ie.radius + 10)).stop(), z = Math.min(240, Math.max(80, ce.length * 2));
      for (let ie = 0; ie < z; ie += 1)
        Se.tick();
    }
    const Ce = /* @__PURE__ */ new Map();
    for (const Se of je)
      Ce.set(Se.source.id, (Ce.get(Se.source.id) || 0) + 1), Ce.set(Se.target.id, (Ce.get(Se.target.id) || 0) + 1);
    return { nodes: ce, links: je, nodeMap: W, degreeMap: Ce };
  }, [c, p, U, O]);
  f.useEffect(() => {
    j && !P.nodeMap.has(j) && b(null);
  }, [P.nodeMap, j]);
  const ae = N || j, _ = f.useMemo(() => {
    const h = /* @__PURE__ */ new Set();
    if (!ae) return h;
    h.add(ae);
    for (const $ of P.links)
      $.source.id === ae ? h.add($.target.id) : $.target.id === ae && h.add($.source.id);
    return h;
  }, [ae, P.links]), ee = j ? P.nodeMap.get(j) ?? null : null, ge = f.useMemo(() => j ? P.links.filter((h) => h.source.id === j || h.target.id === j).map((h) => ({
    type: h.type,
    other: h.source.id === j ? h.target : h.source
  })) : [], [j, P.links]), xe = f.useMemo(() => {
    const h = {};
    for (const $ of O)
      h[$.type] = (h[$.type] || 0) + 1;
    return h;
  }, [O]), ze = (h) => {
    const $ = P.nodeMap.get(h);
    b(h), $ && x({ x: -$.x * S, y: -$.y * S });
  }, ne = () => {
    H(1), x({ x: 0, y: 0 });
  };
  f.useEffect(() => {
    const h = Q.current;
    if (!h) return;
    const $ = (R) => {
      R.preventDefault(), R.stopPropagation();
      const ce = R.deltaY < 0 ? 1.14 : 0.88;
      H((W) => Math.max(0.35, Math.min(3.5, Number((W * ce).toFixed(3)))));
    };
    return h.addEventListener("wheel", $, { passive: !1 }), () => {
      h.removeEventListener("wheel", $);
    };
  }, [c?.nodes.length]);
  const le = (h) => {
    h.target?.closest("[data-node-id]") || (G.current = {
      active: !0,
      startX: h.clientX,
      startY: h.clientY,
      panX: A.x,
      panY: A.y
    });
  }, J = (h) => {
    G.current.active && x({
      x: G.current.panX + (h.clientX - G.current.startX),
      y: G.current.panY + (h.clientY - G.current.startY)
    });
  }, Y = () => {
    G.current.active = !1;
  };
  return d ? /* @__PURE__ */ l.jsxs("div", { className: "cw-card cw-stack-sm", children: [
    /* @__PURE__ */ l.jsxs("div", { className: "cw-banner is-error", children: [
      "加载记忆脉络失败：",
      d
    ] }),
    /* @__PURE__ */ l.jsx("div", { children: /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm", onClick: u, children: "重试" }) })
  ] }) : r && !c ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在梳理记忆脉络…" }) : !c || c.nodes.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "暂时还没有可供绘制的记忆节点。" }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
    /* @__PURE__ */ l.jsxs("div", { className: "cw-card cw-stack-sm", style: { padding: "14px 16px", gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)", minWidth: 52 }, children: "节点类别" }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: `cw-chip${p === "all" ? " is-active" : ""}`,
              onClick: () => y("all"),
              children: [
                "全部 ",
                /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: c.nodes.length })
              ]
            }
          ),
          Object.keys(Ea).map((h) => {
            const $ = c.nodes.filter((R) => R.kind === h).length;
            return $ === 0 ? null : /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: `cw-chip${p === h ? " is-active" : ""}`,
                onClick: () => y(h),
                children: [
                  /* @__PURE__ */ l.jsx(
                    "span",
                    {
                      className: "cw-atlas-dot",
                      style: { background: Wu[h] }
                    }
                  ),
                  Ea[h].label,
                  /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: $ })
                ]
              },
              h
            );
          })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)", minWidth: 52 }, children: "关系连线" }),
        /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: lj.map((h) => {
          const $ = xe[h] || 0, R = U[h];
          return /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: `cw-chip${R ? " is-active" : ""}`,
              title: Xu[h]?.desc,
              onClick: () => M((ce) => ({ ...ce, [h]: !ce[h] })),
              children: [
                Xu[h]?.label || h,
                /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: $ })
              ]
            },
            h
          );
        }) })
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs(
      "div",
      {
        className: "cw-atlas-shell",
        style: g ? { gridTemplateColumns: "minmax(0, 1fr) 360px" } : void 0,
        children: [
          /* @__PURE__ */ l.jsxs(
            "div",
            {
              ref: Q,
              className: "cw-atlas-stage",
              style: g ? { height: "78vh", maxHeight: 920 } : void 0,
              children: [
                /* @__PURE__ */ l.jsxs("div", { className: "cw-atlas-controls", children: [
                  /* @__PURE__ */ l.jsx(
                    "button",
                    {
                      type: "button",
                      className: "cw-icon-btn",
                      title: "放大",
                      onClick: () => H((h) => Math.min(3.5, Number((h * 1.2).toFixed(2)))),
                      children: /* @__PURE__ */ l.jsx(tw, { size: 14 })
                    }
                  ),
                  /* @__PURE__ */ l.jsx(
                    "button",
                    {
                      type: "button",
                      className: "cw-icon-btn",
                      title: "缩小",
                      onClick: () => H((h) => Math.max(0.35, Number((h * 0.82).toFixed(2)))),
                      children: /* @__PURE__ */ l.jsx(lw, { size: 14 })
                    }
                  ),
                  /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-icon-btn", title: "重置视角", onClick: ne, children: /* @__PURE__ */ l.jsx(pd, { size: 14 }) }),
                  /* @__PURE__ */ l.jsx(
                    "button",
                    {
                      type: "button",
                      className: "cw-icon-btn",
                      title: g ? "收起高度" : "放大画布",
                      onClick: () => w((h) => !h),
                      children: g ? /* @__PURE__ */ l.jsx(s0, { size: 14 }) : /* @__PURE__ */ l.jsx(e0, { size: 14 })
                    }
                  )
                ] }),
                /* @__PURE__ */ l.jsx(
                  "svg",
                  {
                    className: "cw-atlas-svg",
                    viewBox: "-380 -280 760 560",
                    onMouseDown: le,
                    onMouseMove: J,
                    onMouseUp: Y,
                    onMouseLeave: Y,
                    onClick: (h) => {
                      h.target?.closest("[data-node-id]") || b(null);
                    },
                    children: /* @__PURE__ */ l.jsxs("g", { transform: `translate(${A.x}, ${A.y}) scale(${S})`, children: [
                      P.links.map((h, $) => {
                        const R = ae ? h.source.id === ae || h.target.id === ae : !1, ce = ae ? R ? 0.92 : 0.08 : h.type === "day" ? 0.32 : 0.55;
                        return /* @__PURE__ */ l.jsx(
                          "line",
                          {
                            x1: h.source.x,
                            y1: h.source.y,
                            x2: h.target.x,
                            y2: h.target.y,
                            stroke: aj[h.type] || "var(--cw-border-strong)",
                            strokeWidth: R ? 1.8 / S : 1 / S,
                            strokeDasharray: h.type === "day" || h.type === "evidence" ? "4 4" : void 0,
                            strokeOpacity: ce
                          },
                          `${h.source.id}-${h.target.id}-${h.type}-${$}`
                        );
                      }),
                      P.nodes.map((h) => {
                        const $ = h.id === j, R = h.id === N, ce = !ae || _.has(h.id), W = P.degreeMap.get(h.id) || 0, je = $ || R || ae && _.has(h.id) || S >= 1.35 && (h.data.importance >= 0.7 || W >= 2) || P.nodes.length <= 24;
                        return /* @__PURE__ */ l.jsxs(
                          "g",
                          {
                            "data-node-id": h.id,
                            transform: `translate(${h.x}, ${h.y})`,
                            style: {
                              cursor: "pointer",
                              opacity: ce ? 1 : 0.18,
                              transition: "opacity 0.16s ease"
                            },
                            onMouseEnter: () => v(h.id),
                            onMouseLeave: () => v((Ce) => Ce === h.id ? null : Ce),
                            onClick: (Ce) => {
                              Ce.stopPropagation(), b(h.id);
                            },
                            children: [
                              ($ || R) && /* @__PURE__ */ l.jsx(
                                "circle",
                                {
                                  r: h.radius + 5,
                                  fill: "none",
                                  stroke: Wu[h.data.kind] || "var(--cw-accent)",
                                  strokeWidth: 1.6 / S,
                                  strokeOpacity: 0.5
                                }
                              ),
                              /* @__PURE__ */ l.jsx(
                                "circle",
                                {
                                  r: h.radius,
                                  fill: Wu[h.data.kind] || "var(--cw-accent)",
                                  stroke: "var(--cw-surface)",
                                  strokeWidth: 1.5 / S
                                }
                              ),
                              je && /* @__PURE__ */ l.jsx(
                                "text",
                                {
                                  x: h.radius + 5,
                                  y: 4 / S,
                                  fontSize: 11.5 / Math.sqrt(S),
                                  fill: "var(--cw-ink)",
                                  style: { pointerEvents: "none", fontWeight: $ ? 600 : 400 },
                                  children: sj(h.data.text)
                                }
                              )
                            ]
                          },
                          h.id
                        );
                      })
                    ] })
                  }
                ),
                /* @__PURE__ */ l.jsxs("div", { className: "cw-atlas-legend", children: [
                  /* @__PURE__ */ l.jsxs("span", { children: [
                    "节点 ",
                    P.nodes.length,
                    " · 连线 ",
                    P.links.length
                  ] }),
                  /* @__PURE__ */ l.jsx("span", { children: "· 滚轮缩放 / 拖拽画布 / 点击节点查看关联" })
                ] })
              ]
            }
          ),
          /* @__PURE__ */ l.jsx("aside", { className: "cw-atlas-inspector", children: ee ? /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
            /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", style: { marginBottom: 0 }, children: [
              /* @__PURE__ */ l.jsx("span", { className: `cw-pill tone-${Ea[ee.data.kind]?.tone || "fact"}`, children: Ea[ee.data.kind]?.label || ee.data.kind }),
              /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: Ey(ee.data.ts) }),
              /* @__PURE__ */ l.jsxs("span", { className: "cw-time", style: { marginLeft: "auto" }, children: [
                "重要度 ",
                Math.round((ee.data.importance ?? 0) * 100),
                "%"
              ] })
            ] }),
            /* @__PURE__ */ l.jsx("p", { className: "cw-prose", style: { fontSize: 14 }, children: ee.data.text }),
            ee.data.subjectKey && /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: [
              "主题键：",
              ee.data.subjectKey
            ] }),
            ee.data.tags.length > 0 && /* @__PURE__ */ l.jsx("div", { className: "cw-tag-row", style: { marginTop: 0 }, children: ee.data.tags.map((h) => /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
              "#",
              h
            ] }, h)) }),
            /* @__PURE__ */ l.jsxs("div", { style: { borderTop: "1px solid var(--cw-border)", paddingTop: 12 }, children: [
              /* @__PURE__ */ l.jsxs("div", { className: "cw-section-title", style: { marginBottom: 8 }, children: [
                "关联记忆（",
                ge.length,
                "）"
              ] }),
              ge.length === 0 ? /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "在当前连线筛选条件下，这条记忆还没有直接关联的其他节点。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 7 }, children: ge.map((h, $) => /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: "cw-neighbor-btn",
                  onClick: () => ze(h.other.id),
                  children: [
                    /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", style: { marginBottom: 4 }, children: [
                      /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: Xu[h.type]?.label || h.type }),
                      /* @__PURE__ */ l.jsx("span", { className: `cw-pill tone-${Ea[h.other.data.kind]?.tone || "fact"}`, children: Ea[h.other.data.kind]?.label || h.other.data.kind }),
                      /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: h.other.data.date })
                    ] }),
                    /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-2)", lineHeight: 1.55 }, children: h.other.data.text.length > 72 ? `${h.other.data.text.slice(0, 72)}…` : h.other.data.text })
                  ]
                },
                `${h.other.id}-${h.type}-${$}`
              )) })
            ] })
          ] }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-empty", style: { padding: "36px 14px", marginBlock: "auto" }, children: [
            /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600, color: "var(--cw-ink-2)", marginBottom: 6 }, children: "点击左侧任意记忆节点" }),
            /* @__PURE__ */ l.jsx("div", { children: "相关记忆会按真实关联聚拢成团，点选后即可高亮它的关联脉络并阅读完整正文。" })
          ] }) })
        ]
      }
    )
  ] });
}
function ij({ records: c, loading: r }) {
  const [d, u] = f.useState("musing"), [p, y] = f.useState("全部"), U = f.useMemo(
    () => c.filter((x) => !x.archived && (x.tags || []).includes("musing")),
    [c]
  ), M = f.useMemo(
    () => c.filter((x) => !x.archived && !!x.details?.howIFelt?.trim()),
    [c]
  ), j = f.useMemo(() => c.filter((x) => {
    if (x.archived || x.kind !== "thread") return !1;
    const g = String(x.details?.status || "open");
    return g !== "done" && g !== "dropped";
  }).slice().sort((x, g) => {
    const w = Ci(x.details?.due), Q = Ci(g.details?.due), G = w === null ? 1e9 : -w, O = Q === null ? 1e9 : -Q;
    return G !== O ? G - O : Date.parse(x.ts) - Date.parse(g.ts);
  }), [c]), b = d === "musing" ? U : d === "felt" ? M : j, N = f.useMemo(() => {
    const x = /* @__PURE__ */ new Map();
    for (const g of b) {
      const w = ld(g).label || "未标注";
      x.set(w, (x.get(w) || 0) + 1);
    }
    return x;
  }, [b]), v = f.useMemo(() => {
    const x = ["全部"];
    for (const g of so)
      N.get(g) && x.push(g);
    for (const g of N.keys())
      g !== "未标注" && !x.includes(g) && x.push(g);
    return N.get("未标注") && x.push("未标注"), x;
  }, [N]), S = f.useMemo(() => d === "promises" || p === "全部" ? b : b.filter((x) => (ld(x).label || "未标注") === p), [d, p, b]), H = f.useMemo(
    () => j.filter((x) => {
      const g = Ci(x.details?.due);
      return g !== null && g > 0;
    }).length,
    [j]
  ), A = Math.max(
    1,
    ...so.map((x) => N.get(x) || 0)
  );
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: [
      ["musing", "胡思乱想", U.length],
      ["felt", "她的感受", M.length],
      ["promises", "挂着的约定", j.length]
    ].map(([x, g, w]) => /* @__PURE__ */ l.jsxs(
      "button",
      {
        type: "button",
        className: `cw-chip${d === x ? " is-active" : ""}`,
        onClick: () => {
          u(x), y("全部");
        },
        children: [
          g,
          " ",
          /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: w })
        ]
      },
      x
    )) }),
    d !== "promises" && b.length > 0 && /* @__PURE__ */ l.jsxs("div", { className: "cw-card cw-stack-sm", style: { padding: "14px 16px" }, children: [
      /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: v.map((x) => {
        const g = x === "全部" ? b.length : N.get(x) || 0;
        return /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: `cw-chip${p === x ? " is-active" : ""}`,
            onClick: () => y(x),
            children: [
              x,
              " ",
              /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: g })
            ]
          },
          x
        );
      }) }),
      so.some((x) => (N.get(x) || 0) > 0) && /* @__PURE__ */ l.jsx("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 10, marginTop: 4 }, children: so.filter((x) => (N.get(x) || 0) > 0).map((x) => {
        const g = N.get(x) || 0, w = Math.round(g / A * 100);
        return /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12 }, children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", marginBottom: 4 }, children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-pill cw-emo-pill", "data-emo": x, children: x }),
            /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
              g,
              " 条"
            ] })
          ] }),
          /* @__PURE__ */ l.jsx("div", { className: "cw-bar-track", style: { height: 5 }, children: /* @__PURE__ */ l.jsx(
            "div",
            {
              style: {
                width: `${w}%`,
                height: "100%",
                borderRadius: 99,
                background: "var(--cw-accent)"
              }
            }
          ) })
        ] }, x);
      }) })
    ] }),
    d === "promises" && /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-strip", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
        /* @__PURE__ */ l.jsx("b", { children: j.length }),
        /* @__PURE__ */ l.jsx("span", { children: "条挂着的约定" })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
        /* @__PURE__ */ l.jsx("b", { style: { color: H > 0 ? "var(--cw-rose)" : void 0 }, children: H }),
        /* @__PURE__ */ l.jsx("span", { children: "条已过原定日期" })
      ] })
    ] }),
    r && c.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在整理记忆片段…" }) : S.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: d === "promises" ? "目前没有挂着的未完成约定。" : "这一视角下暂时还没有符合条件的记录。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 12 }, children: S.map((x) => /* @__PURE__ */ l.jsx(jn, { record: x }, x.id)) })
  ] });
}
function cj({ records: c, loading: r }) {
  const [d, u] = f.useState(""), [p, y] = f.useState(1), [U, M] = f.useState(10), [j, b] = f.useState({}), N = f.useMemo(() => {
    const G = d.trim().toLowerCase();
    return c.filter((O) => O.archived ? !1 : G ? `${O.text} ${O.details?.howIFelt || ""} ${(O.tags || []).join(" ")}`.toLowerCase().includes(G) : !0).slice().sort((O, P) => Date.parse(P.ts) - Date.parse(O.ts));
  }, [c, d]), v = f.useMemo(() => {
    const G = /* @__PURE__ */ new Map();
    for (const O of N) {
      const P = Cl(O.ts), ae = G.get(P) ?? [];
      ae.push(O), G.set(P, ae);
    }
    return Array.from(G.entries()).map(([O, P]) => ({
      day: O,
      month: Wx(P[0]?.ts || `${O}T00:00:00Z`),
      list: P
    }));
  }, [N]), S = Math.max(1, Math.ceil(v.length / U)), H = Math.min(p, S), A = f.useMemo(() => {
    const G = (H - 1) * U;
    return v.slice(G, G + U);
  }, [v, H, U]), x = f.useMemo(() => {
    const G = /* @__PURE__ */ new Map();
    for (const O of A) {
      const P = G.get(O.month) ?? [];
      P.push({ day: O.day, list: O.list }), G.set(O.month, P);
    }
    return Array.from(G.entries()).map(([O, P]) => ({
      month: O,
      total: P.reduce((ae, _) => ae + _.list.length, 0),
      days: P
    }));
  }, [A]), g = (G, O) => G in j ? j[G] : O < 3, w = (G) => {
    b((O) => {
      const P = { ...O };
      for (const ae of A) P[ae.day] = G;
      return P;
    });
  };
  if (r && c.length === 0)
    return /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在按时间梳理记忆…" });
  let Q = 0;
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-search-wrap", children: [
        /* @__PURE__ */ l.jsx("span", { className: "cw-search-icon", children: /* @__PURE__ */ l.jsx(Sl, { size: 15 }) }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "search",
            className: "cw-input has-icon",
            placeholder: "在已加载记忆时间轴中过滤关键词…",
            value: d,
            onChange: (G) => {
              u(G.target.value), y(1);
            }
          }
        )
      ] }),
      A.length > 0 && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
        /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => w(!0), children: "展开本页全部" }),
        /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => w(!1), children: "收起本页全部" })
      ] })
    ] }),
    x.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "没有符合条件的时间轴记录。" }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
      x.map((G) => /* @__PURE__ */ l.jsxs("section", { className: "cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-group-header", children: [
          /* @__PURE__ */ l.jsx("h4", { children: G.month }),
          /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
            G.total,
            " 条记忆 · ",
            G.days.length,
            " 天"
          ] })
        ] }),
        G.days.map(({ day: O, list: P }) => {
          const ae = Q;
          Q += 1;
          const _ = g(O, ae);
          return /* @__PURE__ */ l.jsx(
            Ga,
            {
              title: Cn(O),
              icon: /* @__PURE__ */ l.jsx(bn, { size: 14 }),
              count: `${P.length} 条`,
              open: _,
              onToggle: (ee) => b((ge) => ({ ...ge, [O]: ee })),
              children: /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: P.map((ee) => /* @__PURE__ */ l.jsx(jn, { record: ee, compact: !0 }, ee.id)) })
            },
            O
          );
        })
      ] }, G.month)),
      /* @__PURE__ */ l.jsx(
        Ai,
        {
          page: H,
          pageSize: U,
          totalItems: v.length,
          unitLabel: "天",
          pageSizeOptions: [5, 10, 20],
          onPageChange: (G) => y(G),
          onPageSizeChange: (G) => {
            M(G), y(1);
          }
        }
      )
    ] })
  ] });
}
const oj = [
  { id: "all", label: "全部" },
  { id: "pinned", label: "已锁定" },
  { id: "musing", label: "胡思乱想" },
  { id: "felt", label: "她的感受" },
  { id: "user-emotion", label: "对方情绪" },
  { id: "promises", label: "挂着约定" },
  { id: "episode", label: "经历" },
  { id: "fact", label: "事实" },
  { id: "thread", label: "约定" },
  { id: "person", label: "人物" },
  { id: "self", label: "信念" },
  { id: "rule", label: "规矩" }
];
function rj({ ctx: c, initialSubTab: r }) {
  const [d, u] = f.useState(() => r === "cards" || r === "observe" || r === "timeline" || r === "atlas" || r === "search" ? r : "cards");
  f.useEffect(() => {
    (r === "cards" || r === "observe" || r === "timeline" || r === "atlas" || r === "search") && u(r);
  }, [r]);
  const [p, y] = f.useState(null), [U, M] = f.useState("all"), [j, b] = f.useState(!1), [N, v] = f.useState(1), [S, H] = f.useState(30), [A, x] = f.useState(!0), [g, w] = f.useState({}), [Q, G] = f.useState([]), [O, P] = f.useState(0), [ae, _] = f.useState(!1), [ee, ge] = f.useState(""), [xe, ze] = f.useState(""), [ne, le] = f.useState(!1), [J, Y] = f.useState("episode"), [h, $] = f.useState(() => (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)), [R, ce] = f.useState(""), [W, je] = f.useState(""), [Ce, Se] = f.useState(""), [z, ie] = f.useState(75), [q, Z] = f.useState(!1), [ke, Be] = f.useState(!1), [Oe, oe] = f.useState([]), [we, Qe] = f.useState(!1), [Ze, tt] = f.useState(null), [it, me] = f.useState(!1), [Le, at] = f.useState(""), [Pe, kt] = f.useState(""), [_t, rt] = f.useState(null), [I, ue] = f.useState(!1), [fe, Ne] = f.useState(""), [_e, $e] = f.useState([]), [We, Me] = f.useState(""), [bt, L] = f.useState(""), De = f.useCallback(async () => {
    try {
      const D = await c.invoke("overview");
      c.signal.aborted || y(D);
    } catch {
    }
  }, [c]), xt = f.useCallback(
    async (D, de) => {
      _(!0), ge("");
      try {
        const Ee = Math.max(0, (D - 1) * de), Ie = await c.invoke("records", [
          de,
          Ee,
          U,
          j
        ]);
        if (c.signal.aborted) return;
        const Ye = Array.isArray(Ie?.records) ? Ie.records : [];
        G(Ye), P(Ie?.total ?? Ye.length);
      } catch (Ee) {
        c.signal.aborted || ge(qe(Ee));
      } finally {
        c.signal.aborted || _(!1);
      }
    },
    [c, U, j]
  ), Dt = f.useCallback(async () => {
    Qe(!0);
    try {
      const D = await c.invoke("records", [500, 0, "all", !1]);
      c.signal.aborted || oe(Array.isArray(D?.records) ? D.records : []);
    } catch {
    } finally {
      c.signal.aborted || Qe(!1);
    }
  }, [c]), Qt = f.useCallback(async () => {
    me(!0), at("");
    try {
      const D = await c.invoke("constellation");
      c.signal.aborted || tt(D);
    } catch (D) {
      c.signal.aborted || at(qe(D));
    } finally {
      c.signal.aborted || me(!1);
    }
  }, [c]), sa = f.useCallback(async () => {
    try {
      const D = await c.invoke("merges");
      c.signal.aborted || $e(Array.isArray(D?.merges) ? D.merges : []);
    } catch {
    }
  }, [c]);
  f.useEffect(() => {
    De();
  }, [De]), f.useEffect(() => {
    xt(N, S);
  }, [xt, N, S]), f.useEffect(() => {
    (d === "observe" || d === "timeline") && Oe.length === 0 && Dt(), d === "atlas" && !Ze && Qt(), d === "search" && sa();
  }, [d, Oe.length, Ze, Dt, Qt, sa]);
  const lt = async (D) => {
    D.preventDefault();
    const de = Pe.trim();
    if (!de) {
      rt(null), Ne("");
      return;
    }
    ue(!0), Ne("");
    try {
      const Ee = await c.invoke("search", [de, "*", 50]);
      c.signal.aborted || rt(Array.isArray(Ee?.hits) ? Ee.hits : []);
    } catch (Ee) {
      c.signal.aborted || Ne(qe(Ee));
    } finally {
      c.signal.aborted || ue(!1);
    }
  }, Rt = async (D) => {
    if (!(c.ui?.confirm && !await c.ui.confirm({
      title: "撤销这条合并摘要？",
      body: `将恢复原先合并进去的 ${D.count} 条原始记忆。`
    }))) {
      L(D.id), Me("");
      try {
        const de = await c.invoke("unmerge", [D.id]);
        if (c.signal.aborted) return;
        Me(
          de.restored > 0 ? `已撤销合并，恢复 ${de.restored} 条原始记忆。` : "未找到可恢复的合并原文。"
        ), de.overview && y(de.overview), await Promise.all([sa(), xt(N, S), Dt()]);
      } catch (de) {
        c.signal.aborted || Me(`撤销失败：${qe(de)}`);
      } finally {
        c.signal.aborted || L("");
      }
    }
  }, ia = async (D) => {
    if (D.preventDefault(), !!R.trim()) {
      Be(!0), ge(""), ze("");
      try {
        const de = await c.invoke("memory_create", [{
          kind: J,
          date: h,
          text: R.trim(),
          howIFelt: W.trim(),
          tags: Ce,
          importance: z / 100,
          pinned: J === "rule" ? !0 : q
        }]);
        de?.overview && y(de.overview), ce(""), je(""), Se(""), le(!1), ze("已手动记入记忆库。"), v(1), await Promise.all([xt(1, S), Dt()]);
      } catch (de) {
        ge(qe(de));
      } finally {
        Be(!1);
      }
    }
  }, Et = async (D) => {
    ge(""), ze("");
    try {
      const de = await c.invoke("memory_update", [D]);
      de?.overview && y(de.overview), ze("已保存记忆修订。"), await Promise.all([xt(N, S), Dt()]);
    } catch (de) {
      ge(qe(de));
    }
  }, ca = async (D, de) => {
    ge(""), ze("");
    try {
      const Ee = await c.invoke("memory_toggle_pin", [D.id, de]);
      Ee?.overview && y(Ee.overview), ze(de ? "已锁定这条记忆，将永久豁免衰减与合并。" : "已取消锁定。"), await Promise.all([xt(N, S), Dt()]);
    } catch (Ee) {
      ge(qe(Ee));
    }
  }, zt = async (D, de) => {
    ge(""), ze("");
    try {
      const Ee = await c.invoke("memory_toggle_archive", [D.id, de]);
      Ee?.overview && y(Ee.overview), ze(de ? "已归档这条记忆（勾选「包含已归档」可随时恢复）。" : "已恢复这条记忆。"), await Promise.all([xt(N, S), Dt()]);
    } catch (Ee) {
      ge(qe(Ee));
    }
  }, E = async (D) => {
    if (!(c.ui?.confirm && !await c.ui.confirm({
      title: "确认删除这条记忆？",
      body: D.text.slice(0, 80)
    }))) {
      ge(""), ze("");
      try {
        const de = await c.invoke("memory_delete", [D.id]);
        de?.overview && y(de.overview), ze("已删除该条记忆。"), await Promise.all([xt(N, S), Dt()]);
      } catch (de) {
        ge(qe(de));
      }
    }
  }, pe = () => {
    De(), d === "cards" ? xt(N, S) : d === "observe" || d === "timeline" ? Dt() : d === "atlas" ? Qt() : d === "search" && sa();
  }, be = f.useMemo(() => {
    const D = /* @__PURE__ */ new Map();
    for (const de of Q) {
      const Ee = Cl(de.ts), Ie = D.get(Ee) ?? [];
      Ie.push(de), D.set(Ee, Ie);
    }
    return Array.from(D.entries());
  }, [Q]), T = (D, de) => D in g ? g[D] : de < 3, re = (D) => {
    w((de) => {
      const Ee = { ...de };
      for (const [Ie] of be) Ee[Ie] = D;
      return Ee;
    });
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-strip", style: { justifyContent: "space-between", alignItems: "center" }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 20, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: p?.records ?? O }),
          /* @__PURE__ */ l.jsx("span", { children: "条记忆" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: p?.events ?? "—" }),
          /* @__PURE__ */ l.jsx("span", { children: "条原始事件" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: p?.musing ?? "—" }),
          /* @__PURE__ */ l.jsx("span", { children: "条胡思乱想" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: p?.feelings ?? "—" }),
          /* @__PURE__ */ l.jsx("span", { children: "条当时感受" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: p?.threads ?? "—" }),
          /* @__PURE__ */ l.jsx("span", { children: "条挂着约定" })
        ] }),
        p && /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { style: { fontSize: 16 }, children: Oy(p.bytes) }),
          /* @__PURE__ */ l.jsx("span", { children: "存储占用" })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-icon-btn", onClick: pe, children: [
        /* @__PURE__ */ l.jsx(Oa, { size: 14 }),
        " 刷新"
      ] })
    ] }),
    /* @__PURE__ */ l.jsx("div", { className: "cw-subtabs", role: "tablist", children: [
      ["cards", "全部记忆", Yy],
      ["observe", "观察视角", Nn],
      ["timeline", "时间轴", S1],
      ["atlas", "记忆脉络", o0],
      ["search", "搜索与归并", Sl]
    ].map(([D, de, Ee]) => /* @__PURE__ */ l.jsxs(
      "button",
      {
        type: "button",
        role: "tab",
        "aria-selected": d === D,
        className: `cw-subtab${d === D ? " is-active" : ""}`,
        onClick: () => u(D),
        children: [
          /* @__PURE__ */ l.jsx(Ee, { size: 14 }),
          de
        ]
      },
      D
    )) }),
    d === "cards" && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: oj.map((D) => /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: `cw-chip${U === D.id ? " is-active" : ""}`,
            onClick: () => {
              M(D.id), v(1);
            },
            children: D.label
          },
          D.id
        )) }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-sm is-primary",
              onClick: () => le((D) => !D),
              children: [
                /* @__PURE__ */ l.jsx(qt, { size: 13 }),
                " ",
                ne ? "收起录入" : "手动记一条"
              ]
            }
          ),
          /* @__PURE__ */ l.jsx(
            "button",
            {
              type: "button",
              className: `cw-chip${A ? " is-active" : ""}`,
              onClick: () => x((D) => !D),
              children: A ? "按天折叠" : "平铺列表"
            }
          ),
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--cw-ink-2)", cursor: "pointer" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "checkbox",
                checked: j,
                onChange: (D) => {
                  b(D.target.checked), v(1);
                }
              }
            ),
            "包含已归档"
          ] })
        ] })
      ] }),
      ne && /* @__PURE__ */ l.jsxs("form", { className: "cw-card cw-stack-sm", onSubmit: (D) => void ia(D), children: [
        /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600, fontSize: 14 }, children: "手动记入一条记忆或常驻规则" }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", style: { gap: 10 }, children: [
          /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
            /* @__PURE__ */ l.jsx("span", { children: "类型" }),
            /* @__PURE__ */ l.jsxs(
              "select",
              {
                className: "cw-select",
                value: J,
                onChange: (D) => {
                  const de = D.target.value;
                  Y(de), de === "rule" && Z(!0);
                },
                children: [
                  /* @__PURE__ */ l.jsx("option", { value: "episode", children: "经历（发生过的事）" }),
                  /* @__PURE__ */ l.jsx("option", { value: "fact", children: "事实（稳定信息）" }),
                  /* @__PURE__ */ l.jsx("option", { value: "rule", children: "规矩（常驻必守规则）" }),
                  /* @__PURE__ */ l.jsx("option", { value: "person", children: "人物（关于你的印象）" }),
                  /* @__PURE__ */ l.jsx("option", { value: "self", children: "信念（相处默契与自我认知）" }),
                  /* @__PURE__ */ l.jsx("option", { value: "thread", children: "约定（挂着的话头）" })
                ]
              }
            )
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
            /* @__PURE__ */ l.jsx("span", { children: "发生日期" }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "date",
                className: "cw-input",
                value: h,
                onChange: (D) => $(D.target.value)
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
          /* @__PURE__ */ l.jsx("span", { children: "内容" }),
          /* @__PURE__ */ l.jsx(
            "textarea",
            {
              className: "cw-textarea",
              rows: 3,
              maxLength: 600,
              placeholder: "写下想让她长期记住的事情或规则…",
              value: R,
              onChange: (D) => ce(D.target.value),
              required: !0
            }
          )
        ] }),
        J === "episode" && /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
          /* @__PURE__ */ l.jsx("span", { children: "当时的感受（可选）" }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              maxLength: 200,
              placeholder: "例如：暖暖的、有点小得意…",
              value: W,
              onChange: (D) => je(D.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", style: { gap: 10 }, children: [
          /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
            /* @__PURE__ */ l.jsx("span", { children: "标签（可选，逗号或空格分隔）" }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "例如：插件, 约定",
                value: Ce,
                onChange: (D) => Se(D.target.value)
              }
            )
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-field", children: [
            /* @__PURE__ */ l.jsxs("span", { children: [
              "重要度：",
              z,
              "%"
            ] }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "range",
                min: 20,
                max: 100,
                step: 5,
                value: z,
                onChange: (D) => ie(Number(D.target.value))
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--cw-ink-2)", cursor: "pointer" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "checkbox",
                checked: J === "rule" ? !0 : q,
                disabled: J === "rule",
                onChange: (D) => Z(D.target.checked)
              }
            ),
            "锁定永不衰减与合并"
          ] }),
          /* @__PURE__ */ l.jsx("button", { type: "submit", className: "cw-btn is-sm is-primary", disabled: ke || !R.trim(), children: ke ? "保存中…" : "保存记忆" })
        ] })
      ] }),
      xe && /* @__PURE__ */ l.jsx("div", { className: "cw-banner", children: xe }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: [
          "本页 ",
          Q.length,
          " 条 · 共 ",
          O,
          " 条完整记忆"
        ] }),
        A && be.length > 0 && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
          /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => re(!0), children: "展开本页全部" }),
          /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => re(!1), children: "收起本页全部" })
        ] })
      ] }),
      ee && /* @__PURE__ */ l.jsxs("div", { className: "cw-banner is-error", children: [
        "加载记忆失败：",
        ee
      ] }),
      ae && Q.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在加载记忆库…" }) : Q.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "当前筛选条件下还没有记忆记录。" }) : /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
        A ? /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: be.map(([D, de], Ee) => /* @__PURE__ */ l.jsx(
          Ga,
          {
            title: Cn(D),
            icon: /* @__PURE__ */ l.jsx(bn, { size: 14 }),
            count: `${de.length} 条`,
            open: T(D, Ee),
            onToggle: (Ie) => w((Ye) => ({ ...Ye, [D]: Ie })),
            children: /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 10 }, children: de.map((Ie) => /* @__PURE__ */ l.jsx(
              jn,
              {
                record: Ie,
                onEdit: Et,
                onTogglePin: ca,
                onToggleArchive: zt,
                onDelete: E
              },
              Ie.id
            )) })
          },
          D
        )) }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 12 }, children: Q.map((D) => /* @__PURE__ */ l.jsx(
          jn,
          {
            record: D,
            onEdit: Et,
            onTogglePin: ca,
            onToggleArchive: zt,
            onDelete: E
          },
          D.id
        )) }),
        /* @__PURE__ */ l.jsx(
          Ai,
          {
            page: N,
            pageSize: S,
            totalItems: O,
            unitLabel: "条",
            pageSizeOptions: [20, 30, 50, 100],
            onPageChange: (D) => v(D),
            onPageSizeChange: (D) => {
              H(D), v(1);
            }
          }
        )
      ] })
    ] }),
    d === "observe" && /* @__PURE__ */ l.jsx(ij, { records: Oe, loading: we }),
    d === "timeline" && /* @__PURE__ */ l.jsx(cj, { records: Oe, loading: we }),
    d === "atlas" && /* @__PURE__ */ l.jsx(
      nj,
      {
        data: Ze,
        loading: it,
        error: Le,
        onReload: () => void Qt()
      }
    ),
    d === "search" && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
          /* @__PURE__ */ l.jsx(Sl, { size: 14 }),
          " 全库语义与关键词检索"
        ] }),
        /* @__PURE__ */ l.jsxs("form", { onSubmit: (D) => void lt(D), style: { display: "flex", gap: 10, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("div", { className: "cw-search-wrap", children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-search-icon", children: /* @__PURE__ */ l.jsx(Sl, { size: 15 }) }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "search",
                className: "cw-input has-icon",
                placeholder: "输入关键词，回车检索全库记忆…",
                value: Pe,
                onChange: (D) => kt(D.target.value)
              }
            )
          ] }),
          /* @__PURE__ */ l.jsx("button", { type: "submit", className: "cw-btn is-primary", disabled: I, children: I ? "检索中…" : "搜索" })
        ] }),
        fe && /* @__PURE__ */ l.jsx("div", { className: "cw-banner is-error", children: fe }),
        _t !== null && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { marginTop: 6 }, children: [
          /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: [
            "共命中 ",
            _t.length,
            " 条记录"
          ] }),
          _t.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "24px 16px" }, children: "没有找到与该关键词相关的记忆。" }) : _t.map((D) => /* @__PURE__ */ l.jsx(
            jn,
            {
              record: {
                id: D.id,
                kind: D.kind,
                scope: D.scope,
                ts: D.ts,
                date: D.date,
                text: D.text,
                importance: D.importance,
                tags: D.tags,
                details: D.details
              },
              onEdit: D.id ? Et : void 0,
              onTogglePin: D.id ? ca : void 0,
              extraMeta: /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-accent", children: [
                "相关度 ",
                D.score.toFixed(2)
              ] })
            },
            D.id
          ))
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
          /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
            /* @__PURE__ */ l.jsx(Q1, { size: 14 }),
            " 合并式遗忘摘要（可撤销）"
          ] }),
          /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
            "共 ",
            _e.length,
            " 条"
          ] })
        ] }),
        We && /* @__PURE__ */ l.jsx("div", { className: "cw-banner", children: We }),
        _e.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "24px 16px" }, children: "目前没有夜间合并产生的摘要记录。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: _e.map((D) => /* @__PURE__ */ l.jsxs(
          "article",
          {
            style: {
              padding: "14px 16px",
              borderRadius: "var(--cw-radius-md)",
              background: "var(--cw-surface-muted)",
              border: "1px solid var(--cw-border)"
            },
            children: [
              /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", children: [
                /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: D.date }),
                /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-warn", children: [
                  "合并自 ",
                  D.count,
                  " 条原文"
                ] }),
                /* @__PURE__ */ l.jsx("span", { className: "cw-pill", children: Ea.episode.label }),
                /* @__PURE__ */ l.jsxs(
                  "button",
                  {
                    type: "button",
                    className: "cw-btn is-danger is-sm",
                    style: { marginLeft: "auto" },
                    disabled: bt === D.id,
                    onClick: () => void Rt(D),
                    children: [
                      /* @__PURE__ */ l.jsx(G0, { size: 13 }),
                      bt === D.id ? "恢复中…" : "撤销合并"
                    ]
                  }
                )
              ] }),
              /* @__PURE__ */ l.jsx("p", { className: "cw-prose", style: { fontSize: 13.5 }, children: D.text })
            ]
          },
          D.id
        )) })
      ] })
    ] })
  ] });
}
function uj({ ctx: c }) {
  const [r, d] = f.useState([]), [u, p] = f.useState(!0), [y, U] = f.useState(""), [M, j] = f.useState("all"), [b, N] = f.useState(""), [v, S] = f.useState(!0), [H, A] = f.useState({}), [x, g] = f.useState({}), [w, Q] = f.useState(1), [G, O] = f.useState(7), P = f.useCallback(async () => {
    p(!0), U("");
    try {
      const h = await c.invoke("mind", [500]);
      c.signal.aborted || d(Array.isArray(h?.events) ? h.events : []);
    } catch (h) {
      c.signal.aborted || U(qe(h));
    } finally {
      c.signal.aborted || p(!1);
    }
  }, [c]);
  f.useEffect(() => {
    P();
  }, [P]);
  const ae = f.useMemo(() => {
    const h = r.slice().sort(($, R) => Date.parse(R.ts) - Date.parse($.ts));
    return v ? Ay(h) : h;
  }, [r, v]), _ = f.useMemo(() => {
    const h = /* @__PURE__ */ new Map();
    for (const $ of ae)
      h.set($.type, (h.get($.type) || 0) + 1);
    return Array.from(h.entries()).sort(($, R) => R[1] - $[1]);
  }, [ae]), ee = f.useMemo(() => {
    const h = b.trim().toLowerCase();
    return ae.filter(($) => !(M !== "all" && $.type !== M || h && !`${$.summary || ""} ${$.memoryText || ""} ${JSON.stringify($.refs || {})}`.toLowerCase().includes(h)));
  }, [ae, M, b]), ge = f.useMemo(() => {
    const h = /* @__PURE__ */ new Map();
    for (const $ of ee) {
      const R = Cl($.ts), ce = h.get(R) ?? [];
      ce.push($), h.set(R, ce);
    }
    return Array.from(h.entries());
  }, [ee]), xe = Math.max(1, Math.ceil(ge.length / G)), ze = Math.min(w, xe), ne = f.useMemo(() => {
    const h = (ze - 1) * G;
    return ge.slice(h, h + G);
  }, [ge, ze, G]), le = (h, $) => h in x ? x[h] : $ < 2, J = (h) => {
    g(($) => {
      const R = { ...$ };
      for (const [ce] of ne) R[ce] = h;
      return R;
    });
  }, Y = (h) => {
    A(($) => ({ ...$, [h]: !$[h] }));
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-strip", style: { justifyContent: "space-between", alignItems: "center" }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 22, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: ee.length }),
          /* @__PURE__ */ l.jsx("span", { children: "条当前显示" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: r.length }),
          /* @__PURE__ */ l.jsx("span", { children: "条保留日志（上限 500）" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: ge.length }),
          /* @__PURE__ */ l.jsx("span", { children: "个活跃日期" })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
        /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: `cw-chip${v ? " is-active" : ""}`,
            onClick: () => {
              S((h) => !h), Q(1);
            },
            title: "自动合并 5 秒内同一内容的 thought 与 candidate 记录",
            children: v ? "已合并重复念头" : "显示原始全部"
          }
        ),
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-icon-btn", onClick: () => void P(), disabled: u, children: [
          /* @__PURE__ */ l.jsx(Oa, { size: 14 }),
          " 刷新"
        ] })
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-search-wrap", children: [
          /* @__PURE__ */ l.jsx("span", { className: "cw-search-icon", children: /* @__PURE__ */ l.jsx(Sl, { size: 15 }) }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "search",
              className: "cw-input has-icon",
              placeholder: "搜索心理摘要、关联记忆原文或参数…",
              value: b,
              onChange: (h) => {
                N(h.target.value), Q(1);
              }
            }
          )
        ] }),
        ne.length > 0 && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
          /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => J(!0), children: "展开本页全部" }),
          /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm is-ghost", onClick: () => J(!1), children: "收起本页全部" })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: `cw-chip${M === "all" ? " is-active" : ""}`,
            onClick: () => {
              j("all"), Q(1);
            },
            children: [
              "全部 ",
              /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: ae.length })
            ]
          }
        ),
        _.map(([h, $]) => {
          const R = ad[h] ?? { label: h };
          return /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: `cw-chip${M === h ? " is-active" : ""}`,
              onClick: () => {
                j(h), Q(1);
              },
              children: [
                R.label,
                " ",
                /* @__PURE__ */ l.jsx("span", { className: "cw-chip-count", children: $ })
              ]
            },
            h
          );
        })
      ] })
    ] }),
    y && /* @__PURE__ */ l.jsxs("div", { className: "cw-banner is-error", children: [
      "读取心理记录失败：",
      y
    ] }),
    u && r.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在读取心理轨迹…" }) : ge.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: r.length === 0 ? "目前还没有心理活动记录。" : "没有匹配当前筛选条件的心理日志。" }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
      ne.map(([h, $], R) => {
        const ce = le(h, R);
        return /* @__PURE__ */ l.jsx(
          Ga,
          {
            title: Cn(h),
            icon: /* @__PURE__ */ l.jsx(bn, { size: 14 }),
            count: `${$.length} 条`,
            open: ce,
            onToggle: (W) => g((je) => ({ ...je, [h]: W })),
            children: /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: $.map((W, je) => {
              const Ce = `${W.ts}-${W.type}-${je}`, Se = ad[W.type] ?? { label: W.type, tone: "soft" }, z = Object.entries(W.refs || {}).filter(
                ([Z, ke]) => ke !== void 0 && ke !== "" && Z !== "memoryId"
              ), ie = H[Ce] === !0, q = W.memoryKind ? Ea[W.memoryKind]?.label ?? W.memoryKind : "记忆";
              return /* @__PURE__ */ l.jsxs("article", { className: "cw-card", style: { padding: "16px 18px" }, children: [
                /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", children: [
                  /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: W.time || zi(W.ts) }),
                  /* @__PURE__ */ l.jsx("span", { className: `cw-pill tone-${Se.tone}`, children: Se.label }),
                  typeof W.refs?.memoryId == "string" && /* @__PURE__ */ l.jsx("span", { className: "cw-pill", children: "关联记忆" })
                ] }),
                /* @__PURE__ */ l.jsx("p", { className: "cw-prose", children: W.summary || W.text }),
                W.memoryText && /* @__PURE__ */ l.jsxs("div", { className: "cw-callout is-felt", style: { marginTop: 12 }, children: [
                  /* @__PURE__ */ l.jsxs(
                    "button",
                    {
                      type: "button",
                      onClick: () => Y(Ce),
                      style: {
                        appearance: "none",
                        border: 0,
                        background: "none",
                        padding: 0,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: "var(--cw-ink-3)",
                        marginBottom: ie ? 0 : 4
                      },
                      children: [
                        ie ? /* @__PURE__ */ l.jsx(Aa, { size: 13 }) : /* @__PURE__ */ l.jsx(Wa, { size: 13 }),
                        "关联",
                        q,
                        "原文（",
                        ie ? "点击展开" : "点击收起",
                        "）"
                      ]
                    }
                  ),
                  !ie && /* @__PURE__ */ l.jsx("div", { children: W.memoryText })
                ] }),
                z.length > 0 && /* @__PURE__ */ l.jsx("div", { className: "cw-tag-row", children: z.map(([Z, ke]) => /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
                  Z,
                  ": ",
                  String(ke)
                ] }, Z)) })
              ] }, Ce);
            }) })
          },
          h
        );
      }),
      /* @__PURE__ */ l.jsx(
        Ai,
        {
          page: ze,
          pageSize: G,
          totalItems: ge.length,
          unitLabel: "天",
          pageSizeOptions: [5, 7, 15],
          onPageChange: (h) => Q(h),
          onPageSizeChange: (h) => {
            O(h), Q(1);
          }
        }
      )
    ] })
  ] });
}
function iy({
  value: c,
  label: r,
  color: d
}) {
  const u = Math.max(0, Math.min(100, Math.round(c)));
  return /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 10 }, children: [
    /* @__PURE__ */ l.jsx(
      "div",
      {
        className: "cw-ring",
        style: {
          background: `conic-gradient(${d} 0 ${u}%, var(--cw-bg-subtle) ${u}% 100%)`
        },
        children: /* @__PURE__ */ l.jsx("span", { className: "cw-ring-val", children: u })
      }
    ),
    /* @__PURE__ */ l.jsxs("div", { children: [
      /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: r }),
      /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 13.5, fontWeight: 600 }, children: [
        u,
        " / 100"
      ] })
    ] })
  ] });
}
function dj({
  dashboard: c,
  loadingDashboard: r,
  dashboardError: d,
  navigate: u,
  petDisplayName: p
}) {
  if (d && !c)
    return /* @__PURE__ */ l.jsxs("div", { className: "cw-banner is-error", children: [
      "读取总览失败：",
      d
    ] });
  if (!c)
    return /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: r ? "正在同步此刻状态…" : "暂无状态数据。" });
  const y = c, U = p || Dy(y.name), M = y.lifeNow ?? null, j = M?.currentSegment ?? null, b = M?.nextSegment ?? null, N = (y.agenda || []).find((A) => A.time > y.now.time), v = Ay(y.mind || []).slice(-6).reverse(), S = y.journal?.[0] ?? null, H = (y.upcomingMilestones ?? []).filter((A) => A.daysLeft <= 3);
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    d && /* @__PURE__ */ l.jsxs("div", { className: "cw-banner is-error", children: [
      "刷新时遇到一点问题：",
      d
    ] }),
    H.length > 0 && /* @__PURE__ */ l.jsxs("div", { className: "cw-banner", style: { alignItems: "center" }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx(_i, { size: 15 }),
        /* @__PURE__ */ l.jsx("span", { children: H.slice(0, 3).map((A) => `${A.label}（${A.daysLeft === 0 ? "就是今天" : `还有 ${A.daysLeft} 天`}）`).join(" · ") })
      ] }),
      /* @__PURE__ */ l.jsx(
        "button",
        {
          type: "button",
          className: "cw-btn is-sm is-primary",
          onClick: () => u("calendar", { subTab: "wall" }),
          children: "打开纪念墙"
        }
      )
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
          /* @__PURE__ */ l.jsx(kn, { size: 14 }),
          " 此刻状态"
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
          M?.dayTypeName && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: M.dayTypeName }),
          /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-ok", children: M?.mood || y.now.moodLabel || (y.now.mood > 65 ? "心情不错" : y.now.mood < 40 ? "有点低落" : "平静") }),
          /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-warn", children: [
            "在 ",
            j?.location || y.now.location || "房间里"
          ] }),
          y.now.sleeping && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-violet", children: "休息中" })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-hero-row", children: [
        /* @__PURE__ */ l.jsxs("div", { style: { minWidth: 220, flex: 1 }, children: [
          /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 20, fontWeight: 600, letterSpacing: "0.02em", marginBottom: 4 }, children: [
            U,
            " · ",
            j ? j.activity : y.now.sleeping ? "正在睡觉" : `正在${y.now.activity || "发呆"}`
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 13.5, color: "var(--cw-ink-2)" }, children: [
            y.relationship.relation || "陪伴",
            y.relationship.daysTogether ? ` · 相伴第 ${y.relationship.daysTogether} 天` : "",
            " · ",
            y.now.date,
            " ",
            y.now.weekday,
            " ",
            y.now.time
          ] }),
          j && (j.outfit || j.scene || j.detail) && /* @__PURE__ */ l.jsxs("div", { className: "cw-callout", style: { marginTop: 10, padding: "8px 11px" }, children: [
            /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", marginBottom: j.detail ? 4 : 0 }, children: [
              /* @__PURE__ */ l.jsxs("span", { className: "cw-pill", children: [
                j.start,
                "–",
                j.end
              ] }),
              j.outfit && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-accent", children: [
                "穿着：",
                j.outfit
              ] }),
              j.scene && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill", children: [
                "场景：",
                j.scene
              ] })
            ] }),
            j.detail && /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-2)" }, children: j.detail })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 13, color: "var(--cw-ink-3)", marginTop: 8 }, children: [
            b ? `接下来：${b.start} ${b.activity}${b.location ? ` · ${b.location}` : ""}` : N ? `接下来：${N.time} ${N.title}${N.place ? ` · ${N.place}` : ""}` : "今天余下的时间没有固定安排",
            " · ",
            y.counts.unanswered > 0 ? `还有 ${y.counts.unanswered} 个待回应的主动联系` : "暂无待回应的主动联系"
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-gauges", children: [
          /* @__PURE__ */ l.jsx(iy, { value: y.now.energy, label: "精力", color: "var(--cw-sage)" }),
          /* @__PURE__ */ l.jsx(iy, { value: y.now.mood, label: "心情", color: "var(--cw-amber)" })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs(
        "div",
        {
          className: "cw-stat-strip",
          style: { marginTop: 18, background: "var(--cw-surface-muted)" },
          children: [
            /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
              /* @__PURE__ */ l.jsx("b", { children: y.counts.proactiveToday }),
              /* @__PURE__ */ l.jsxs("span", { children: [
                "/ ",
                y.counts.proactiveCap || "不限",
                " 今日主动"
              ] })
            ] }),
            /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
              /* @__PURE__ */ l.jsx("b", { children: y.counts.musingToday }),
              /* @__PURE__ */ l.jsxs("span", { children: [
                "/ ",
                y.counts.musingCap,
                " 今日走神"
              ] })
            ] }),
            /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
              /* @__PURE__ */ l.jsx("b", { children: y.memory.records }),
              /* @__PURE__ */ l.jsx("span", { children: "条结构化记忆" })
            ] }),
            /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
              /* @__PURE__ */ l.jsx("b", { children: y.relationship.promises }),
              /* @__PURE__ */ l.jsx("span", { children: "个挂着的约定" })
            ] }),
            /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
              /* @__PURE__ */ l.jsx("b", { children: y.journal.length }),
              /* @__PURE__ */ l.jsx("span", { children: "篇生活手记" })
            ] })
          ]
        }
      )
    ] }),
    /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", children: [
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
          /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
            /* @__PURE__ */ l.jsx(ja, { size: 14 }),
            " 记忆库速览"
          ] }),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-ghost is-sm",
              onClick: () => u("memory"),
              children: [
                "进入记忆库 ",
                /* @__PURE__ */ l.jsx(no, { size: 13 })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-3", style: { gap: 10 }, children: [
          /* @__PURE__ */ l.jsxs("div", { className: "cw-card", style: { padding: "12px 14px", background: "var(--cw-surface-muted)" }, children: [
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "记忆条数" }),
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 20, fontWeight: 600 }, children: y.memory.records })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { className: "cw-card", style: { padding: "12px 14px", background: "var(--cw-surface-muted)" }, children: [
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "未完约定" }),
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 20, fontWeight: 600 }, children: y.memory.threads })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { className: "cw-card", style: { padding: "12px 14px", background: "var(--cw-surface-muted)" }, children: [
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "自定规矩" }),
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 20, fontWeight: 600 }, children: y.memory.rules })
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: [
          "原始事件 ",
          y.memory.events,
          " 条 · 归档 ",
          y.memory.archived,
          " · 合并 ",
          y.memory.merged,
          " · 体积 ",
          Oy(y.memory.bytes)
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
          /* @__PURE__ */ l.jsx(
            "button",
            {
              type: "button",
              className: "cw-chip",
              onClick: () => u("memory", { subTab: "observe" }),
              children: "胡思乱想与感受"
            }
          ),
          /* @__PURE__ */ l.jsx(
            "button",
            {
              type: "button",
              className: "cw-chip",
              onClick: () => u("memory", { subTab: "atlas" }),
              children: "记忆脉络图"
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
          /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
            /* @__PURE__ */ l.jsx(Mi, { size: 14 }),
            " 关系与温度"
          ] }),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-ghost is-sm",
              onClick: () => u("bond"),
              children: [
                "关系与画像 ",
                /* @__PURE__ */ l.jsx(no, { size: 13 })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "baseline", gap: 10 }, children: [
          /* @__PURE__ */ l.jsxs("span", { style: { fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums" }, children: [
            Math.round((y.relationship.closeness ?? 0.5) * 100),
            "%"
          ] }),
          /* @__PURE__ */ l.jsxs("span", { style: { fontSize: 13, color: "var(--cw-ink-3)" }, children: [
            "亲密度 · ",
            y.relationship.name || "你",
            y.relationship.relation ? `（${y.relationship.relation}）` : ""
          ] })
        ] }),
        /* @__PURE__ */ l.jsx("div", { className: "cw-bar-track", children: /* @__PURE__ */ l.jsx(
          "div",
          {
            className: "cw-bar-fill",
            style: { width: `${Math.max(4, Math.min(100, Math.round((y.relationship.closeness ?? 0.5) * 100)))}%` }
          }
        ) }),
        /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: [
          "提炼理解 ",
          y.model.length,
          " 条 · 关系备注 ",
          y.relationship.notes.length,
          " 条 · 已浮现回忆 ",
          y.relationship.surfaced,
          " 次"
        ] }),
        S && /* @__PURE__ */ l.jsxs(
          "div",
          {
            className: "cw-callout",
            style: { marginTop: 4, cursor: "pointer" },
            onClick: () => u("journal"),
            children: [
              /* @__PURE__ */ l.jsxs("span", { className: "cw-callout-label", children: [
                "最近一则手记 · ",
                S.kind
              ] }),
              S.text
            ]
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
          /* @__PURE__ */ l.jsx(ud, { size: 14 }),
          " 最近一次主动联系决策"
        ] }),
        y.decision && /* @__PURE__ */ l.jsx(
          "span",
          {
            className: `cw-pill ${y.decision.code === "send" || y.decision.score >= y.decision.threshold ? "tone-ok" : "tone-danger"}`,
            children: y.decision.code === "send" || y.decision.score >= y.decision.threshold ? "决定开口" : "暂缓开口"
          }
        )
      ] }),
      y.decision ? /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums", color: "var(--cw-accent)" }, children: y.decision.score >= 0 ? `+${y.decision.score.toFixed(2)}` : y.decision.score.toFixed(2) }),
          /* @__PURE__ */ l.jsxs("span", { style: { fontSize: 13, color: "var(--cw-ink-3)" }, children: [
            "阈值 ",
            Number(y.decision.threshold).toFixed(2),
            " · ",
            zi(y.decision.at),
            y.decision.source ? ` · 由头「${y.decision.source}」` : ""
          ] })
        ] }),
        Array.isArray(y.decision.terms) && y.decision.terms.length > 0 && (() => {
          const A = Math.max(0.1, ...y.decision.terms.map((x) => Math.abs(x.value)));
          return /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 7, marginTop: 4 }, children: y.decision.terms.map((x, g) => {
            const w = Math.min(50, Math.abs(x.value) / A * 50);
            return /* @__PURE__ */ l.jsxs("div", { className: "cw-decision-term", children: [
              /* @__PURE__ */ l.jsx("span", { children: x.label }),
              /* @__PURE__ */ l.jsx("div", { className: "cw-decision-track", children: /* @__PURE__ */ l.jsx(
                "div",
                {
                  className: "cw-decision-fill",
                  style: {
                    width: `${w}%`,
                    left: x.value >= 0 ? "50%" : void 0,
                    right: x.value < 0 ? "50%" : void 0,
                    background: x.value >= 0 ? "var(--cw-sage)" : "var(--cw-rose)"
                  }
                }
              ) }),
              /* @__PURE__ */ l.jsx("b", { style: { textAlign: "right", fontVariantNumeric: "tabular-nums" }, children: x.value >= 0 ? `+${x.value.toFixed(2)}` : x.value.toFixed(2) })
            ] }, `${x.label}-${g}`);
          }) });
        })(),
        y.decision.reason && /* @__PURE__ */ l.jsxs("div", { className: "cw-callout", style: { marginTop: 6 }, children: [
          /* @__PURE__ */ l.jsx("span", { className: "cw-callout-label", children: "决策说明" }),
          y.decision.reason
        ] })
      ] }) : /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "26px 16px" }, children: "还没有最近一次主动决策；等她下一次评估，或在「心理轨迹」里看候选念头。" })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", children: [
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", children: [
          /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
            /* @__PURE__ */ l.jsx(dd, { size: 14 }),
            " 今日安排"
          ] }),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-ghost is-sm",
              onClick: () => u("schedule"),
              children: [
                "进入日程 ",
                /* @__PURE__ */ l.jsx(no, { size: 13 })
              ]
            }
          )
        ] }),
        M && M.items.length > 0 ? /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
          M.title && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5, color: "var(--cw-ink-2)", marginBottom: 2 }, children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: M.dayTypeName }),
            /* @__PURE__ */ l.jsx("span", { children: M.title }),
            M.actualCount > 0 && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-ok", children: [
              "今日实录 ",
              M.actualCount,
              " 条"
            ] })
          ] }),
          M.items.map((A, x) => {
            const g = !!(j && A.start === j.start && A.end === j.end && A.activity === j.activity), w = A.end <= y.now.time;
            return /* @__PURE__ */ l.jsxs(
              "div",
              {
                style: {
                  display: "grid",
                  gridTemplateColumns: "88px minmax(0, 1fr)",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: "var(--cw-radius-sm)",
                  background: g ? "var(--cw-accent-soft)" : "var(--cw-surface-muted)",
                  border: `1px solid ${g ? "var(--cw-accent)" : "var(--cw-border)"}`,
                  opacity: w && !g ? 0.68 : 1
                },
                children: [
                  /* @__PURE__ */ l.jsxs("div", { style: { fontWeight: 600, fontSize: 12.5, fontVariantNumeric: "tabular-nums", color: "var(--cw-accent)" }, children: [
                    A.start,
                    "–",
                    A.end
                  ] }),
                  /* @__PURE__ */ l.jsxs("div", { style: { minWidth: 0 }, children: [
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
                      /* @__PURE__ */ l.jsx("span", { style: { fontWeight: 600, overflowWrap: "anywhere" }, children: A.activity }),
                      g && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: "进行中" })
                    ] }),
                    /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)", marginTop: 2 }, children: [
                      A.location ? `地点：${A.location}` : "",
                      A.outfit ? `${A.location ? " · " : ""}穿着：${A.outfit}` : ""
                    ] })
                  ] })
                ]
              },
              `${A.start}-${A.end}-${x}`
            );
          })
        ] }) : y.agenda.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "24px 16px" }, children: "今天还没有排定的日程安排。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: y.agenda.map((A, x) => {
          const g = N && A.time === N.time && A.title === N.title, w = A.time < y.now.time;
          return /* @__PURE__ */ l.jsxs(
            "div",
            {
              style: {
                display: "grid",
                gridTemplateColumns: "56px minmax(0, 1fr)",
                gap: 12,
                padding: "10px 12px",
                borderRadius: "var(--cw-radius-sm)",
                background: g ? "var(--cw-accent-soft)" : "var(--cw-surface-muted)",
                border: `1px solid ${g ? "var(--cw-accent)" : "var(--cw-border)"}`,
                opacity: w ? 0.72 : 1
              },
              children: [
                /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600, fontVariantNumeric: "tabular-nums", color: "var(--cw-accent)" }, children: A.time }),
                /* @__PURE__ */ l.jsxs("div", { style: { minWidth: 0 }, children: [
                  /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 500, overflowWrap: "anywhere" }, children: A.title }),
                  A.place && /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: [
                    "地点：",
                    A.place
                  ] })
                ] })
              ]
            },
            `${A.time}-${A.title}-${x}`
          );
        }) })
      ] }),
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", children: [
          /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
            /* @__PURE__ */ l.jsx(po, { size: 14 }),
            " 今日心理片段"
          ] }),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-ghost is-sm",
              onClick: () => u("mind"),
              children: [
                "全部轨迹 ",
                /* @__PURE__ */ l.jsx(no, { size: 13 })
              ]
            }
          )
        ] }),
        v.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "24px 16px" }, children: "今天暂时还没有记录心理片段。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: v.map((A, x) => {
          const g = ad[A.type] ?? { label: A.type, tone: "soft" };
          return /* @__PURE__ */ l.jsxs(
            "div",
            {
              style: {
                padding: "10px 12px",
                borderRadius: "var(--cw-radius-sm)",
                background: "var(--cw-surface-muted)",
                border: "1px solid var(--cw-border)"
              },
              children: [
                /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", style: { marginBottom: 5 }, children: [
                  /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: zi(A.ts || A.at) }),
                  /* @__PURE__ */ l.jsx("span", { className: `cw-pill tone-${g.tone}`, children: g.label })
                ] }),
                /* @__PURE__ */ l.jsx("p", { className: "cw-prose", style: { fontSize: 13.5 }, children: A.summary || A.text })
              ]
            },
            `${A.ts}-${x}`
          );
        }) })
      ] })
    ] })
  ] });
}
const Ju = {
  plan: { label: "规划日程前", hint: "请角色规划或细化日程前，带出规划前只读查询工具与约定" },
  moment: { label: "时段切换时", hint: "自然跨段或改完此刻勾选通知时，按绑定分类带出执行期工具与提示词" },
  free: { label: "自由时间轻唤时", hint: "白天自由档位或点「现在轻唤一次」时，带出执行期工具与提示词" },
  env: { label: "常驻背景约定", hint: "以极简一句写进系统背景，平时聊天也记得此约定" }
}, cy = {
  free: "自由活动",
  busy: "忙碌占用",
  asleep: "睡眠休息"
}, oy = {
  accent: "紫粉",
  amber: "琥珀",
  sage: "鼠尾草绿",
  plum: "柔梅",
  rose: "玫瑰红",
  slate: "石板灰",
  teal: "青绿"
}, ry = {
  entertainment: "娱乐休闲",
  meal: "吃饭美食",
  outing: "出门逛逛",
  creative: "创作折腾",
  social: "互动分享",
  other: "其他"
}, uy = {
  morning: "上午",
  noon: "午间",
  afternoon: "下午",
  evening: "傍晚",
  night: "夜间"
}, fj = {
  wardrobe: {
    flagKey: "wardrobe",
    settingName: "内置衣柜与素材库",
    prepareDesc: 'companion_wardrobe(action="list", category="outfits") · 规划前查询可用服装正名',
    executeDesc: 'companion_wardrobe(action="wear", outfit="服饰名") · 换装并同步当前穿着'
  },
  imggen: {
    flagKey: "imggen",
    settingName: "内置生图工坊",
    prepareDesc: '（规划阶段无需调用，出图前可按需查 companion_draw(action="keywords")）',
    executeDesc: 'companion_draw(prompt="...", characters=[...], situation="...") · 拍照出图存相册（可选发 QQ）'
  }
}, dy = "__cw_custom_tool__";
function Fu({
  title: c,
  steps: r,
  detectedTools: d,
  visibleWorldGroups: u,
  probeReady: p,
  onChange: y
}) {
  const [U, M] = f.useState({}), j = f.useMemo(() => {
    const S = /* @__PURE__ */ new Set();
    for (const H of u)
      for (const A of H.tools) S.add(A);
    return S;
  }, [u]), b = () => y([...r, { toolName: "", purpose: "", argsHint: "" }]), N = (S, H) => y(r.map((A, x) => x === S ? { ...A, ...H } : A)), v = (S) => {
    M({}), y(r.filter((H, A) => A !== S));
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 7 }, children: [
    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between" }, children: [
      /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600, color: "var(--cw-ink-2)" }, children: c }),
      /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-ghost is-sm", onClick: b, children: [
        /* @__PURE__ */ l.jsx(qt, { size: 12 }),
        " 添加工具"
      ] })
    ] }),
    r.length === 0 ? /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "暂未配置工具步骤" }) : r.map((S, H) => {
      const A = S.toolName.trim(), x = !!A && d.has(A), g = u.length > 0, w = !g || !!U[H] || !!A && !j.has(A);
      return /* @__PURE__ */ l.jsxs(
        "div",
        {
          style: {
            display: "grid",
            gridTemplateColumns: "minmax(150px, 200px) minmax(110px, 1fr) minmax(95px, 130px) auto auto",
            gap: 6,
            alignItems: "center"
          },
          children: [
            w ? /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4, alignItems: "center", minWidth: 0 }, children: [
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  style: { minWidth: 0, flex: 1 },
                  placeholder: "手填工具名（如 feast_eat）",
                  value: S.toolName,
                  onChange: (Q) => N(H, { toolName: Q.target.value })
                }
              ),
              g && /* @__PURE__ */ l.jsx(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-ghost is-sm",
                  style: { padding: "4px 6px", fontSize: 11 },
                  title: "切回从已装插件下拉选择",
                  onClick: () => M((Q) => ({ ...Q, [H]: !1 })),
                  children: "选"
                }
              )
            ] }) : /* @__PURE__ */ l.jsxs(
              "select",
              {
                className: "cw-input",
                value: A,
                onChange: (Q) => {
                  const G = Q.target.value;
                  if (G === dy) {
                    M((O) => ({ ...O, [H]: !0 }));
                    return;
                  }
                  N(H, { toolName: G });
                },
                children: [
                  /* @__PURE__ */ l.jsx("option", { value: "", children: "-- 请选择已装工具 --" }),
                  u.map((Q) => /* @__PURE__ */ l.jsx("optgroup", { label: Q.label, children: Q.tools.map((G) => /* @__PURE__ */ l.jsx("option", { value: G, children: G }, `${Q.id}:${G}`)) }, Q.id)),
                  /* @__PURE__ */ l.jsx("option", { value: dy, children: "✎ 手动输入其他工具名…" })
                ]
              }
            ),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "用途说明（如 开吃一道菜并记账）",
                value: S.purpose,
                onChange: (Q) => N(H, { purpose: Q.target.value })
              }
            ),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "参数提示（可选）",
                value: S.argsHint ?? "",
                onChange: (Q) => N(H, { argsHint: Q.target.value })
              }
            ),
            p && A ? /* @__PURE__ */ l.jsx(
              "span",
              {
                className: `cw-tool-dot ${x ? "is-found" : "is-missing"}`,
                title: x ? "当前实例已加载此工具，可直接联调" : "当前实例未检测到此工具，请确认插件已安装启用或工具名拼写无误",
                children: x ? "● 已检测到" : "○ 未检测到"
              }
            ) : /* @__PURE__ */ l.jsx("span", {}),
            /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-danger is-sm",
                onClick: () => v(H),
                title: "移除此工具",
                children: /* @__PURE__ */ l.jsx(Gt, { size: 12 })
              }
            )
          ]
        },
        H
      );
    })
  ] });
}
const cd = "cw_hidden_probe_worlds_v1";
function mj() {
  try {
    const c = window.localStorage.getItem(cd);
    if (!c) return [];
    const r = JSON.parse(c);
    return Array.isArray(r) ? r.filter((d) => typeof d == "string") : [];
  } catch {
    return [];
  }
}
function hj({ petName: c = "她", capabilities: r, builtinFlags: d, saving: u, onSave: p }) {
  const [y, U] = f.useState(r), [M, j] = f.useState(!1), [b, N] = f.useState([]), [v, S] = f.useState(!1), [H, A] = f.useState(!1), [x, g] = f.useState(""), [w, Q] = f.useState(""), [G, O] = f.useState(!1), [P, ae] = f.useState(!1), [_, ee] = f.useState(!0), [ge, xe] = f.useState({}), [ze, ne] = f.useState(!1), [le, J] = f.useState({}), [Y, h] = f.useState(() => mj()), $ = f.useRef(JSON.stringify(r));
  f.useEffect(() => {
    const I = JSON.stringify(r);
    I !== $.current && ($.current = I, U(r), j(!1), Q(""));
  }, [r]);
  const R = f.useCallback(async () => {
    A(!0);
    try {
      const I = await fetch("/api/worlds", { cache: "no-store" });
      if (!I.ok) throw new Error(`HTTP ${I.status}`);
      const ue = await I.json(), fe = Array.isArray(ue) ? ue : Array.isArray(ue?.worlds) ? ue.worlds : [], Ne = [];
      for (const _e of fe) {
        if (!_e || typeof _e != "object") continue;
        const $e = _e, We = typeof $e.id == "string" ? $e.id : "";
        if (!We) continue;
        const Me = typeof $e.label == "string" && $e.label.trim() ? $e.label.trim() : We, bt = typeof $e.status == "string" ? $e.status : "unknown", L = Array.isArray($e.tools) ? $e.tools.filter((De) => typeof De == "string" && !!De.trim()) : [];
        Ne.push({ id: We, label: Me, status: bt, tools: L });
      }
      N(Ne), S(!0);
    } catch {
      S(!1);
    } finally {
      A(!1);
    }
  }, []);
  f.useEffect(() => {
    R();
  }, [R]);
  const ce = f.useMemo(
    () => b.filter((I) => I.id !== "chaomuwen-xishuwen" && I.tools.length > 0),
    [b]
  ), W = f.useMemo(() => {
    const I = /* @__PURE__ */ new Set();
    for (const ue of b)
      if (ue.status === "active" || ue.status === "online" || ue.status === "unknown")
        for (const fe of ue.tools) I.add(fe);
    return I;
  }, [b]), je = f.useMemo(() => new Set(Y), [Y]), Ce = (I) => {
    h((ue) => {
      const fe = ue.includes(I), Ne = fe ? ue.filter((_e) => _e !== I) : [...ue, I];
      try {
        window.localStorage.setItem(cd, JSON.stringify(Ne));
      } catch {
      }
      return fe || J((_e) => ({ ..._e, [I]: !1 })), Ne;
    });
  }, Se = () => {
    h([]);
    try {
      window.localStorage.removeItem(cd);
    } catch {
    }
  }, z = (I) => {
    J((ue) => ({ ...ue, [I]: !ue[I] }));
  }, ie = f.useMemo(
    () => ce.filter((I) => !je.has(I.id)).map((I) => ({ id: I.id, label: I.label, tools: I.tools })),
    [ce, je]
  ), q = f.useMemo(() => {
    const I = [], ue = /* @__PURE__ */ new Set();
    for (const fe of ie)
      for (const Ne of fe.tools)
        ue.has(Ne) || (ue.add(Ne), I.push({ tool: Ne, worldLabel: fe.label }));
    return I;
  }, [ie]), Z = f.useMemo(
    () => ce.reduce((I, ue) => I + ue.tools.length, 0),
    [ce]
  ), ke = f.useMemo(
    () => ce.filter((I) => je.has(I.id)).length,
    [ce, je]
  ), Be = (I) => {
    g(I), typeof navigator < "u" && navigator.clipboard?.writeText && navigator.clipboard.writeText(I).catch(() => {
    }), window.setTimeout(() => g((ue) => ue === I ? "" : ue), 1800);
  }, Oe = (I, ue) => {
    U((fe) => ({
      ...fe,
      categories: fe.categories.map((Ne, _e) => _e === I ? { ...Ne, ...ue } : Ne)
    })), j(!0);
  }, oe = () => {
    const I = `cat_${Date.now().toString(36).slice(-5)}`;
    U((ue) => ({
      ...ue,
      categories: [
        ...ue.categories,
        {
          id: I,
          label: "新事件分类",
          color: "rose",
          behavior: "free",
          allowFreeWake: !0,
          keywords: [],
          momentIntro: "",
          builtin: !1
        }
      ]
    })), ae(!0), j(!0);
  }, we = (I) => {
    U((ue) => {
      const fe = ue.categories[I];
      return !fe || fe.builtin ? ue : {
        ...ue,
        categories: ue.categories.filter((Ne, _e) => _e !== I),
        slots: ue.slots.map((Ne) => ({
          ...Ne,
          triggerCategories: (Ne.triggerCategories ?? []).filter((_e) => _e !== fe.id)
        }))
      };
    }), j(!0);
  }, Qe = (I) => {
    xe((ue) => ({ ...ue, [I]: !ue[I] }));
  }, Ze = (I, ue) => {
    U((fe) => ({
      ...fe,
      slots: fe.slots.map((Ne, _e) => _e === I ? { ...Ne, ...ue } : Ne)
    })), j(!0);
  }, tt = () => {
    const I = `slot_${Date.now().toString(36).slice(-5)}`;
    U((ue) => ({
      ...ue,
      slots: [
        ...ue.slots,
        {
          slot: I,
          label: "新建能力槽位",
          description: "自定义外部插件能力槽位，可按触发时机与绑定分类自动生效。",
          provider: "external",
          builtin: !1,
          builtinAvailable: !1,
          triggerStages: ["moment", "free"],
          triggerCategories: [],
          priority: "primary",
          prepareTools: [],
          executeTools: [],
          promptNote: ""
        }
      ]
    })), ee(!0), xe((ue) => ({ ...ue, [I]: !0 })), j(!0);
  }, it = (I) => {
    U((ue) => {
      const fe = ue.slots[I];
      return !fe || fe.builtin ? ue : {
        ...ue,
        slots: ue.slots.filter((Ne, _e) => _e !== I)
      };
    }), j(!0);
  }, me = (I, ue) => {
    const fe = y.slots[I]?.triggerStages ?? [], Ne = fe.includes(ue) ? fe.filter((_e) => _e !== ue) : [...fe, ue];
    Ze(I, { triggerStages: Ne });
  }, Le = (I, ue) => {
    const fe = y.slots[I]?.triggerCategories ?? [], Ne = fe.includes(ue) ? fe.filter((_e) => _e !== ue) : [...fe, ue];
    Ze(I, { triggerCategories: Ne });
  }, at = f.useMemo(
    () => new Map((y.categories ?? []).map((I) => [I.id, I.label])),
    [y.categories]
  ), Pe = (I, ue) => {
    U((fe) => ({
      ...fe,
      actions: fe.actions.map((Ne, _e) => _e === I ? { ...Ne, ...ue } : Ne)
    })), j(!0);
  }, kt = () => {
    const I = `act-${Date.now().toString(36).slice(-5)}`;
    U((ue) => ({
      ...ue,
      actions: [
        ...ue.actions,
        {
          id: I,
          name: "新的自定义活动",
          category: "entertainment",
          enabled: !0,
          dayTypes: [],
          timeWindows: [],
          description: "",
          tools: [],
          cooldownHours: 12,
          weight: 3
        }
      ]
    })), j(!0);
  }, _t = (I) => {
    U((ue) => ({
      ...ue,
      actions: ue.actions.filter((fe, Ne) => Ne !== I)
    })), j(!0);
  }, rt = async () => {
    const I = /* @__PURE__ */ new Set();
    for (const _e of y.categories ?? []) {
      const $e = _e.id.trim();
      if (!$e) {
        Q(`事件分类「${_e.label || "未命名"}」缺少英文 ID，请填写后再保存。`);
        return;
      }
      if (I.has($e)) {
        Q(`事件分类 ID「${$e}」重复，请改成唯一的 ID 后再保存。`);
        return;
      }
      I.add($e);
    }
    const ue = /* @__PURE__ */ new Set();
    for (const _e of y.slots) {
      const $e = _e.slot.trim();
      if (!$e) {
        Q(`能力槽位「${_e.label || "未命名"}」缺少英文 ID，请填写后再保存。`);
        return;
      }
      if (ue.has($e)) {
        Q(`能力槽位 ID「${$e}」重复，请改成唯一的 ID 后再保存。`);
        return;
      }
      ue.add($e);
    }
    const fe = [];
    for (const _e of y.slots) {
      if (_e.provider !== "external") continue;
      [..._e.prepareTools, ..._e.executeTools].some((We) => !We.toolName.trim()) && fe.push(_e.label);
    }
    const Ne = y.actions.filter((_e) => _e.tools.some(($e) => !$e.toolName.trim())).map((_e) => _e.name);
    if (fe.length > 0 || Ne.length > 0) {
      const _e = [...fe, ...Ne].join("、");
      Q(`以下条目里存在未填「工具名」的空步骤：${_e}。请先填好工具名或点右侧删除空行后再保存，避免被自动清理。`);
      return;
    }
    Q(""), await p(y), j(!1);
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs(
      "div",
      {
        className: "cw-banner",
        style: {
          position: "sticky",
          top: 8,
          zIndex: 20,
          background: "color-mix(in srgb, var(--cw-surface) 94%, transparent)",
          backdropFilter: "blur(8px)",
          border: `1px solid ${M ? "var(--cw-accent)" : "var(--cw-border)"}`,
          color: "var(--cw-ink-2)",
          boxShadow: M ? "0 6px 20px rgba(0, 0, 0, 0.12)" : "0 2px 10px rgba(0, 0, 0, 0.05)"
        },
        children: [
          /* @__PURE__ */ l.jsx("span", { children: M ? /* @__PURE__ */ l.jsx("b", { style: { color: "var(--cw-accent)" }, children: "你有未保存的口子修改，改完记得点右侧保存~" }) : /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
            "每个标准能力槽位同时只允许单一来源生效（",
            /* @__PURE__ */ l.jsx("b", { children: "关闭 / 外部插件工具 / 未来内置模块" }),
            "），以后收编进本插件时一键切换内置，零冲突。"
          ] }) }),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-primary is-sm",
              disabled: u,
              onClick: () => void rt(),
              children: [
                /* @__PURE__ */ l.jsx(wa, { size: 13 }),
                " ",
                u ? "保存中…" : M ? "保存全部口子 *" : "保存全部口子"
              ]
            }
          )
        ]
      }
    ),
    w && /* @__PURE__ */ l.jsx("div", { className: "cw-banner is-error", children: w }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs(
        "div",
        {
          className: "cw-card-head",
          style: { marginBottom: G ? 2 : 0, cursor: "pointer", userSelect: "none" },
          onClick: () => O((I) => !I),
          children: [
            /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", style: { display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
              G ? /* @__PURE__ */ l.jsx(Wa, { size: 14 }) : /* @__PURE__ */ l.jsx(Aa, { size: 14 }),
              /* @__PURE__ */ l.jsx(hd, { size: 14 }),
              " 当前实例已检测到的外部插件工具",
              v && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-ok", children: [
                ce.length,
                " 个插件 · 下拉可选 ",
                q.length,
                "/",
                Z,
                " 个工具"
              ] }),
              ke > 0 && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill", children: [
                "已隐藏 ",
                ke,
                " 个插件"
              ] })
            ] }),
            /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, alignItems: "center" }, onClick: (I) => I.stopPropagation(), children: [
              ke > 0 && /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-ghost is-sm",
                  onClick: Se,
                  children: [
                    /* @__PURE__ */ l.jsx(Nn, { size: 12 }),
                    " 全部显示"
                  ]
                }
              ),
              /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-ghost is-sm",
                  disabled: H,
                  onClick: () => void R(),
                  children: [
                    /* @__PURE__ */ l.jsx(Oa, { size: 12 }),
                    " ",
                    H ? "探测中…" : "重新探测"
                  ]
                }
              )
            ] })
          ]
        }
      ),
      G && (v ? ce.length === 0 ? /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-2)" }, children: "当前实例只加载了本插件，暂未检测到其他外部工具插件。装好外部插件并启用后，点右上角「重新探测」就会自动列出全部可用工具名，下方输入框也能直接下拉选用。" }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 8 }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: [
          "点击插件行可展开/折叠工具列表；点击工具名可复制；对不需要的插件点「隐藏工具」，会同步从下方工具名下拉框中过滤掉。",
          x && /* @__PURE__ */ l.jsxs("b", { style: { marginLeft: 8, color: "var(--cw-accent)" }, children: [
            "已复制：",
            x
          ] })
        ] }),
        ce.map((I) => {
          const ue = je.has(I.id), fe = !!le[I.id] && !ue;
          return /* @__PURE__ */ l.jsxs(
            "div",
            {
              style: {
                padding: "9px 11px",
                borderRadius: "var(--cw-radius-sm)",
                background: "var(--cw-surface-muted)",
                border: "1px solid var(--cw-border)",
                opacity: ue ? 0.62 : 1,
                display: "grid",
                gap: fe ? 8 : 0
              },
              children: [
                /* @__PURE__ */ l.jsxs(
                  "div",
                  {
                    style: {
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                      cursor: ue ? "default" : "pointer",
                      userSelect: "none"
                    },
                    onClick: () => {
                      ue || z(I.id);
                    },
                    children: [
                      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }, children: [
                        fe ? /* @__PURE__ */ l.jsx(Wa, { size: 13 }) : /* @__PURE__ */ l.jsx(Aa, { size: 13 }),
                        /* @__PURE__ */ l.jsx("b", { style: { fontSize: 13 }, children: I.label }),
                        /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: I.id }),
                        /* @__PURE__ */ l.jsx("span", { className: `cw-pill ${I.status === "active" ? "tone-ok" : ""}`, children: I.status }),
                        /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
                          I.tools.length,
                          " 个工具"
                        ] }),
                        ue && /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: "已从下拉隐藏" })
                      ] }),
                      /* @__PURE__ */ l.jsx(
                        "button",
                        {
                          type: "button",
                          className: "cw-btn is-ghost is-sm",
                          onClick: (Ne) => {
                            Ne.stopPropagation(), Ce(I.id);
                          },
                          title: ue ? "恢复在探测区与下方工具名下拉框中显示该插件的工具" : "一键隐藏该插件的所有工具，并从下方工具名下拉框中过滤",
                          children: ue ? /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
                            /* @__PURE__ */ l.jsx(Nn, { size: 12 }),
                            " 显示工具"
                          ] }) : /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
                            /* @__PURE__ */ l.jsx(sd, { size: 12 }),
                            " 隐藏工具"
                          ] })
                        }
                      )
                    ]
                  }
                ),
                fe && /* @__PURE__ */ l.jsx("div", { className: "cw-tag-row", children: I.tools.map((Ne) => /* @__PURE__ */ l.jsx(
                  "button",
                  {
                    type: "button",
                    className: "cw-chip",
                    style: { padding: "2px 8px", fontSize: 11.5 },
                    onClick: () => Be(Ne),
                    title: "点击复制工具名",
                    children: Ne
                  },
                  Ne
                )) })
              ]
            },
            I.id
          );
        })
      ] }) : /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "未能读取宿主插件列表（不影响手填工具名，点「重新探测」可重试）。" }))
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs(
        "div",
        {
          className: "cw-card-head",
          style: { marginBottom: P ? 4 : 0, cursor: "pointer", userSelect: "none" },
          onClick: () => ae((I) => !I),
          children: [
            /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", style: { display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
              P ? /* @__PURE__ */ l.jsx(Wa, { size: 14 }) : /* @__PURE__ */ l.jsx(Aa, { size: 14 }),
              /* @__PURE__ */ l.jsx(Vy, { size: 14 }),
              " 日程事件分类配置",
              /* @__PURE__ */ l.jsxs("span", { className: "cw-pill", children: [
                "共 ",
                (y.categories ?? []).length,
                " 个分类"
              ] })
            ] }),
            /* @__PURE__ */ l.jsx("div", { style: { display: "flex", gap: 6 }, onClick: (I) => I.stopPropagation(), children: /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: oe, children: [
              /* @__PURE__ */ l.jsx(qt, { size: 13 }),
              " 新增事件分类"
            ] }) })
          ]
        }
      ),
      P && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 8 }, children: [
        /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "内置 7 个基础分类可改名、换色与改轻唤策略；你也可以自由新增分类（如「追番刷B站」「练歌K歌」），再到下方能力槽位勾选绑定，到点自动触发对应提示词。" }),
        (y.categories ?? []).map((I, ue) => /* @__PURE__ */ l.jsxs(
          "div",
          {
            style: {
              padding: "11px 13px",
              borderRadius: "var(--cw-radius-sm)",
              background: "var(--cw-surface-muted)",
              border: "1px solid var(--cw-border)",
              display: "grid",
              gap: 8
            },
            children: [
              /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
                /* @__PURE__ */ l.jsx("span", { className: `cw-color-dot tone-${I.color}` }),
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { width: 130, fontWeight: 600 },
                    placeholder: "分类显示名",
                    value: I.label,
                    onChange: (fe) => Oe(ue, { label: fe.target.value })
                  }
                ),
                I.builtin ? /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
                  I.id,
                  " · 内置"
                ] }) : /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { width: 130 },
                    placeholder: "英文ID（如 bilibili）",
                    value: I.id,
                    onChange: (fe) => {
                      const Ne = fe.target.value.replace(/[^\w-]/g, "").slice(0, 32), _e = I.id;
                      U(($e) => ({
                        ...$e,
                        categories: $e.categories.map((We, Me) => Me === ue ? { ...We, id: Ne } : We),
                        slots: _e && Ne ? $e.slots.map((We) => ({
                          ...We,
                          triggerCategories: (We.triggerCategories ?? []).map((Me) => Me === _e ? Ne : Me)
                        })) : $e.slots
                      })), j(!0);
                    }
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "select",
                  {
                    className: "cw-input",
                    style: { width: 100 },
                    value: I.color,
                    onChange: (fe) => Oe(ue, { color: fe.target.value }),
                    children: Object.keys(oy).map((fe) => /* @__PURE__ */ l.jsx("option", { value: fe, children: oy[fe] }, fe))
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "select",
                  {
                    className: "cw-input",
                    style: { width: 108 },
                    value: I.behavior,
                    onChange: (fe) => Oe(ue, { behavior: fe.target.value }),
                    children: Object.keys(cy).map((fe) => /* @__PURE__ */ l.jsx("option", { value: fe, children: cy[fe] }, fe))
                  }
                ),
                /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }, children: [
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "checkbox",
                      checked: I.allowFreeWake,
                      onChange: (fe) => Oe(ue, { allowFreeWake: fe.target.checked })
                    }
                  ),
                  "允许自由时间轻唤"
                ] }),
                !I.builtin && /* @__PURE__ */ l.jsx(
                  "button",
                  {
                    type: "button",
                    className: "cw-btn is-danger is-sm",
                    style: { marginLeft: "auto" },
                    onClick: () => we(ue),
                    title: "删除此自建分类",
                    children: /* @__PURE__ */ l.jsx(Gt, { size: 12 })
                  }
                )
              ] }),
              /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "minmax(160px, 1fr) minmax(160px, 1fr)", gap: 8 }, children: [
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    placeholder: "自动归类关键词（逗号分隔，如 B站,追番,看番）",
                    value: (I.keywords ?? []).join(", "),
                    onChange: (fe) => Oe(ue, {
                      keywords: fe.target.value.split(/[,，、\s]+/).map((Ne) => Ne.trim()).filter(Boolean)
                    })
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    placeholder: "切入该分类时的开场导语（可选，如「到追番时间啦！」）",
                    value: I.momentIntro ?? "",
                    onChange: (fe) => Oe(ue, { momentIntro: fe.target.value })
                  }
                )
              ] })
            ]
          },
          `cat-row-${ue}`
        ))
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs(
        "div",
        {
          className: "cw-card-head",
          style: { marginBottom: _ ? 4 : 0, cursor: "pointer", userSelect: "none" },
          onClick: () => ee((I) => !I),
          children: [
            /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", style: { display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
              _ ? /* @__PURE__ */ l.jsx(Wa, { size: 14 }) : /* @__PURE__ */ l.jsx(Aa, { size: 14 }),
              /* @__PURE__ */ l.jsx(rd, { size: 14 }),
              " 能力槽位与分类绑定",
              /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-ok", children: [
                "已启用 ",
                y.slots.filter((I) => I.provider !== "off").length,
                "/",
                y.slots.length
              ] })
            ] }),
            /* @__PURE__ */ l.jsx("div", { style: { display: "flex", gap: 6 }, onClick: (I) => I.stopPropagation(), children: /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: tt, children: [
              /* @__PURE__ */ l.jsx(qt, { size: 13 }),
              " 新建能力槽位"
            ] }) })
          ]
        }
      ),
      _ && /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: y.slots.map((I, ue) => {
        const fe = !!ge[I.slot], Ne = I.triggerStages ?? [], _e = I.triggerCategories ?? [], $e = fj[I.slot], We = $e ? !!d?.[$e.flagKey] : !1;
        return /* @__PURE__ */ l.jsxs(
          "div",
          {
            style: {
              padding: "13px 15px",
              borderRadius: "var(--cw-radius-md)",
              background: "var(--cw-surface-muted)",
              border: `1px solid ${I.provider !== "off" ? "var(--cw-accent)" : "var(--cw-border)"}`
            },
            children: [
              /* @__PURE__ */ l.jsxs(
                "div",
                {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                    cursor: "pointer",
                    userSelect: "none"
                  },
                  onClick: () => Qe(I.slot),
                  children: [
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", minWidth: 0 }, children: [
                      fe ? /* @__PURE__ */ l.jsx(Wa, { size: 14 }) : /* @__PURE__ */ l.jsx(Aa, { size: 14 }),
                      /* @__PURE__ */ l.jsx("b", { children: I.label }),
                      /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: I.slot }),
                      /* @__PURE__ */ l.jsx("span", { className: `cw-pill ${I.provider === "external" ? "tone-ok" : I.provider === "builtin" ? We ? "tone-accent" : "tone-warn" : ""}`, children: I.provider === "external" ? "外部工具已接入" : I.provider === "builtin" ? We ? "内置能力接管" : "内置待开启" : "未启用" }),
                      /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
                        "时机 ",
                        Ne.length,
                        " · 分类 ",
                        _e.length === 0 ? "不限(非睡眠)" : _e.map((Me) => at.get(Me) || Me).join("/")
                      ] })
                    ] }),
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6 }, onClick: (Me) => Me.stopPropagation(), children: [
                      /* @__PURE__ */ l.jsxs(
                        "select",
                        {
                          className: "cw-input",
                          style: { width: 155 },
                          value: I.provider,
                          onChange: (Me) => {
                            const bt = Me.target.value;
                            Ze(ue, { provider: bt }), (bt === "external" || bt === "builtin") && xe((L) => ({ ...L, [I.slot]: !0 }));
                          },
                          children: [
                            /* @__PURE__ */ l.jsx("option", { value: "off", children: "未启用（留口子）" }),
                            /* @__PURE__ */ l.jsx("option", { value: "external", children: "外接第三方工具" }),
                            I.builtinAvailable && /* @__PURE__ */ l.jsx("option", { value: "builtin", children: We ? "使用内置能力" : "使用内置能力（需配置页启用）" })
                          ]
                        }
                      ),
                      !I.builtin && /* @__PURE__ */ l.jsx(
                        "button",
                        {
                          type: "button",
                          className: "cw-btn is-danger is-sm",
                          onClick: () => it(ue),
                          title: "删除此自建能力槽位",
                          children: /* @__PURE__ */ l.jsx(Gt, { size: 12 })
                        }
                      )
                    ] })
                  ]
                }
              ),
              fe && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 11, marginTop: 11, paddingTop: 11, borderTop: "1px dashed var(--cw-border)" }, children: [
                /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: I.builtin ? "minmax(140px, 210px) minmax(180px, 1fr)" : "minmax(120px, 160px) minmax(130px, 190px) minmax(160px, 1fr)", gap: 8 }, children: [
                  !I.builtin && /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "text",
                      className: "cw-input",
                      placeholder: "自定义槽位ID（如 bili）",
                      value: I.slot,
                      onChange: (Me) => {
                        const bt = Me.target.value.replace(/[^\w-]/g, "").slice(0, 40), L = I.slot;
                        Ze(ue, { slot: bt }), xe((De) => {
                          const xt = { ...De, [bt]: !0 };
                          return L !== bt && delete xt[L], xt;
                        });
                      }
                    }
                  ),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "text",
                      className: "cw-input",
                      placeholder: "槽位显示名称",
                      value: I.label,
                      onChange: (Me) => Ze(ue, { label: Me.target.value })
                    }
                  ),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "text",
                      className: "cw-input",
                      placeholder: "槽位用途说明",
                      value: I.description,
                      onChange: (Me) => Ze(ue, { description: Me.target.value })
                    }
                  )
                ] }),
                /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 5 }, children: [
                  /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, fontWeight: 600, color: "var(--cw-ink-2)" }, children: "何时触发此槽位（多选）" }),
                  /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: Object.keys(Ju).map((Me) => {
                    const bt = Ne.includes(Me);
                    return /* @__PURE__ */ l.jsx(
                      "button",
                      {
                        type: "button",
                        className: `cw-chip${bt ? " is-active" : ""}`,
                        style: { padding: "3px 10px", fontSize: 11.5 },
                        title: Ju[Me].hint,
                        onClick: () => me(ue, Me),
                        children: Ju[Me].label
                      },
                      Me
                    );
                  }) })
                ] }),
                /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 5 }, children: [
                  /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
                    /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600, color: "var(--cw-ink-2)" }, children: "绑定触发的事件分类（全不选 = 任意非睡眠分类均可触发）" }),
                    /* @__PURE__ */ l.jsxs(
                      "select",
                      {
                        className: "cw-input",
                        style: { width: 150, fontSize: 12 },
                        value: I.priority || "primary",
                        onChange: (Me) => Ze(ue, { priority: Me.target.value }),
                        title: "时段切换提醒里的展示分组：主推显示为本场景专属，顺带显示在下方可选联动",
                        children: [
                          /* @__PURE__ */ l.jsx("option", { value: "primary", children: "主推（本场景专属）" }),
                          /* @__PURE__ */ l.jsx("option", { value: "secondary", children: "顺带（可选联动）" })
                        ]
                      }
                    )
                  ] }),
                  /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: (y.categories ?? []).map((Me) => {
                    const bt = _e.includes(Me.id);
                    return /* @__PURE__ */ l.jsxs(
                      "button",
                      {
                        type: "button",
                        className: `cw-chip${bt ? " is-active" : ""}`,
                        style: { padding: "3px 9px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 5 },
                        onClick: () => Le(ue, Me.id),
                        children: [
                          /* @__PURE__ */ l.jsx("span", { className: `cw-color-dot tone-${Me.color}` }),
                          Me.label
                        ]
                      },
                      Me.id
                    );
                  }) })
                ] }),
                I.provider === "external" ? /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
                  /* @__PURE__ */ l.jsx(
                    Fu,
                    {
                      title: "规划日程前调用的只读查询工具（需勾选「规划日程前」才会带出）",
                      steps: I.prepareTools,
                      detectedTools: W,
                      visibleWorldGroups: ie,
                      probeReady: v,
                      onChange: (Me) => Ze(ue, { prepareTools: Me })
                    }
                  ),
                  /* @__PURE__ */ l.jsx(
                    Fu,
                    {
                      title: "日程时段切换 / 自由时间触发时调用的动作工具链",
                      steps: I.executeTools,
                      detectedTools: W,
                      visibleWorldGroups: ie,
                      probeReady: v,
                      onChange: (Me) => Ze(ue, { executeTools: Me })
                    }
                  ),
                  /* @__PURE__ */ l.jsxs("div", { children: [
                    /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)", marginBottom: 4 }, children: [
                      "给模型的自然语言约定（触发时直接随工具带给",
                      c,
                      "）"
                    ] }),
                    /* @__PURE__ */ l.jsx(
                      "input",
                      {
                        type: "text",
                        className: "cw-input",
                        value: I.promptNote,
                        onChange: (Me) => Ze(ue, { promptNote: Me.target.value })
                      }
                    )
                  ] })
                ] }) : I.provider === "builtin" ? /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 8 }, children: [
                  !We && $e && /* @__PURE__ */ l.jsxs(
                    "div",
                    {
                      style: {
                        fontSize: 12,
                        padding: "8px 10px",
                        borderRadius: "var(--cw-radius-sm)",
                        background: "color-mix(in srgb, var(--cw-amber) 14%, var(--cw-surface))",
                        border: "1px solid color-mix(in srgb, var(--cw-amber) 45%, var(--cw-border))",
                        color: "var(--cw-ink)"
                      },
                      children: [
                        "尚未在「配置 → 内置能力」开启「",
                        $e.settingName,
                        "」：开启前左侧不显示工坊面板，也不会向",
                        c,
                        "下发内置工具。"
                      ]
                    }
                  ),
                  $e && /* @__PURE__ */ l.jsxs(
                    "div",
                    {
                      style: {
                        fontSize: 12,
                        padding: "9px 11px",
                        borderRadius: "var(--cw-radius-sm)",
                        background: "var(--cw-surface)",
                        border: "1px solid var(--cw-border)",
                        color: "var(--cw-ink-2)",
                        display: "grid",
                        gap: 4
                      },
                      children: [
                        /* @__PURE__ */ l.jsxs("div", { children: [
                          /* @__PURE__ */ l.jsx("b", { children: "内置规划前工具：" }),
                          /* @__PURE__ */ l.jsx("code", { children: $e.prepareDesc })
                        ] }),
                        /* @__PURE__ */ l.jsxs("div", { children: [
                          /* @__PURE__ */ l.jsx("b", { children: "内置执行期工具：" }),
                          /* @__PURE__ */ l.jsx("code", { children: $e.executeDesc })
                        ] })
                      ]
                    }
                  ),
                  /* @__PURE__ */ l.jsxs("div", { children: [
                    /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)", marginBottom: 4 }, children: [
                      "给模型的补充约定（触发时随内置工具一并带给",
                      c,
                      "）"
                    ] }),
                    /* @__PURE__ */ l.jsx(
                      "input",
                      {
                        type: "text",
                        className: "cw-input",
                        value: I.promptNote,
                        onChange: (Me) => Ze(ue, { promptNote: Me.target.value })
                      }
                    )
                  ] })
                ] }) : /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: [
                  "当前槽位为「未启用」，把右上角切到「外接第三方工具」",
                  I.builtinAvailable ? "或「使用内置能力」" : "",
                  "即可生效。"
                ] })
              ] })
            ]
          },
          `slot-row-${ue}`
        );
      }) })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs(
        "div",
        {
          className: "cw-card-head",
          style: { marginBottom: ze ? 4 : 0, cursor: "pointer", userSelect: "none" },
          onClick: () => ne((I) => !I),
          children: [
            /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", style: { display: "inline-flex", alignItems: "center", gap: 6 }, children: [
              ze ? /* @__PURE__ */ l.jsx(Wa, { size: 14 }) : /* @__PURE__ */ l.jsx(Aa, { size: 14 }),
              /* @__PURE__ */ l.jsx(F0, { size: 14 }),
              " 自定义活动与娱乐动作库（共 ",
              y.actions.length,
              " 条）"
            ] }),
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm",
                onClick: (I) => {
                  I.stopPropagation(), ne(!0), kt();
                },
                children: [
                  /* @__PURE__ */ l.jsx(qt, { size: 14 }),
                  " 新增活动动作"
                ]
              }
            )
          ]
        }
      ),
      ze && /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: y.actions.map((I, ue) => /* @__PURE__ */ l.jsxs(
        "div",
        {
          style: {
            padding: "14px 16px",
            borderRadius: "var(--cw-radius-md)",
            background: "var(--cw-surface-muted)",
            border: "1px solid var(--cw-border)",
            opacity: I.enabled ? 1 : 0.65
          },
          children: [
            /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }, children: [
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "checkbox",
                  role: "switch",
                  className: "cw-switch",
                  checked: I.enabled,
                  onChange: (fe) => Pe(ue, { enabled: fe.target.checked })
                }
              ),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  style: { width: 200, fontWeight: 600 },
                  value: I.name,
                  onChange: (fe) => Pe(ue, { name: fe.target.value })
                }
              ),
              /* @__PURE__ */ l.jsx(
                "select",
                {
                  className: "cw-input",
                  style: { width: 118 },
                  value: I.category,
                  onChange: (fe) => Pe(ue, { category: fe.target.value }),
                  children: Object.keys(ry).map((fe) => /* @__PURE__ */ l.jsx("option", { value: fe, children: ry[fe] }, fe))
                }
              ),
              /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--cw-ink-2)" }, children: [
                "冷却(h)",
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "number",
                    className: "cw-input",
                    style: { width: 62 },
                    min: 0,
                    max: 168,
                    value: I.cooldownHours,
                    onChange: (fe) => Pe(ue, { cooldownHours: Number(fe.target.value) || 0 })
                  }
                )
              ] }),
              /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--cw-ink-2)" }, children: [
                "权重",
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "number",
                    className: "cw-input",
                    style: { width: 58 },
                    min: 1,
                    max: 10,
                    value: I.weight,
                    onChange: (fe) => Pe(ue, { weight: Number(fe.target.value) || 1 })
                  }
                )
              ] }),
              /* @__PURE__ */ l.jsx(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-danger is-sm",
                  style: { marginLeft: "auto" },
                  onClick: () => _t(ue),
                  children: /* @__PURE__ */ l.jsx(Gt, { size: 13 })
                }
              )
            ] }),
            /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 8 }, children: [
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: `活动描述（给${c}规划或挑选娱乐时参考）`,
                  value: I.description,
                  onChange: (fe) => Pe(ue, { description: fe.target.value })
                }
              ),
              /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
                /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "适合时段：" }),
                Object.keys(uy).map((fe) => {
                  const Ne = I.timeWindows.includes(fe);
                  return /* @__PURE__ */ l.jsx(
                    "button",
                    {
                      type: "button",
                      className: `cw-chip${Ne ? " is-active" : ""}`,
                      style: { padding: "2px 9px", fontSize: 11.5 },
                      onClick: () => {
                        const _e = Ne ? I.timeWindows.filter(($e) => $e !== fe) : [...I.timeWindows, fe];
                        Pe(ue, { timeWindows: _e });
                      },
                      children: uy[fe]
                    },
                    fe
                  );
                }),
                /* @__PURE__ */ l.jsx("span", { style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: "（全不选 = 全天皆可）" })
              ] }),
              /* @__PURE__ */ l.jsx(
                Fu,
                {
                  title: "玩这项活动时顺手调用的工具链（可选）",
                  steps: I.tools,
                  detectedTools: W,
                  visibleWorldGroups: ie,
                  probeReady: v,
                  onChange: (fe) => Pe(ue, { tools: fe })
                }
              )
            ] })
          ]
        },
        I.id
      )) })
    ] })
  ] });
}
const Pu = {
  daily: "日常陪伴",
  creative: "灵感创作",
  rest: "充电休整",
  outdoor: "出门外出",
  work: "工作办公"
}, fy = {
  any: "全周皆可",
  weekday: "工作日偏好",
  weekend: "周末偏好"
};
function pj({
  petName: c = "她",
  dayTypes: r,
  tomorrow: d,
  tomorrowWeights: u,
  saving: p,
  onSave: y,
  onApplyToDay: U
}) {
  const [M, j] = f.useState(r), [b, N] = f.useState(!1), v = new Map(u.map((g) => [g.dayType.id, g])), S = (g, w) => {
    j((Q) => Q.map((G, O) => O === g ? { ...G, ...w } : G)), N(!0);
  }, H = () => {
    const g = `custom-${Date.now().toString(36).slice(-4)}`;
    j((w) => [
      ...w,
      {
        id: g,
        name: "自定义日型",
        group: "daily",
        enabled: !0,
        baseWeight: 2,
        weekAffinity: "any",
        isWork: !1,
        guide: "写下这一天的整体节奏与氛围引导…"
      }
    ]), N(!0);
  }, A = (g) => {
    j((w) => w.filter((Q, G) => G !== g)), N(!0);
  }, x = async () => {
    await y(M), N(!1);
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
          /* @__PURE__ */ l.jsx(ja, { size: 14 }),
          " 明日（",
          d,
          "）动态抽签概率预览"
        ] }),
        /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: "自动结合近 7 天历史、连庄抑制、久违补偿、情绪与天气" })
      ] }),
      /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 10 }, children: u.filter((g) => g.dayType.enabled).sort((g, w) => w.probability - g.probability).map((g) => /* @__PURE__ */ l.jsxs(
        "div",
        {
          style: {
            padding: "10px 14px",
            borderRadius: "var(--cw-radius-sm)",
            background: "var(--cw-surface-muted)",
            border: "1px solid var(--cw-border)"
          },
          children: [
            /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 6, flexWrap: "wrap" }, children: [
              /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8 }, children: [
                /* @__PURE__ */ l.jsx("b", { children: g.dayType.name }),
                /* @__PURE__ */ l.jsx("span", { className: "cw-pill", children: Pu[g.dayType.group] }),
                /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
                  "基础权 ",
                  g.baseWeight,
                  " → 有效 ",
                  g.effectiveWeight
                ] })
              ] }),
              /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 10 }, children: [
                /* @__PURE__ */ l.jsxs("b", { style: { fontVariantNumeric: "tabular-nums", color: "var(--cw-accent)" }, children: [
                  g.probability,
                  "%"
                ] }),
                /* @__PURE__ */ l.jsx(
                  "button",
                  {
                    type: "button",
                    className: "cw-btn is-sm is-ghost",
                    onClick: () => void U(d, g.dayType.id),
                    children: "锁定明天用此日型"
                  }
                )
              ] })
            ] }),
            /* @__PURE__ */ l.jsx("div", { className: "cw-bar-track", style: { height: 6, marginBottom: g.reasons.length ? 7 : 0 }, children: /* @__PURE__ */ l.jsx("div", { className: "cw-bar-fill", style: { width: `${Math.max(2, Math.min(100, g.probability))}%` } }) }),
            g.reasons.length > 0 && /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: g.reasons.map((w, Q) => /* @__PURE__ */ l.jsxs(
              "span",
              {
                className: `cw-pill ${w.multiplier < 1 ? "tone-warn" : "tone-ok"}`,
                children: [
                  w.label,
                  " ×",
                  w.multiplier
                ]
              },
              Q
            )) })
          ]
        },
        g.dayType.id
      )) })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
          "自定义日型与基础权重（共 ",
          M.length,
          " 项）"
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8 }, children: [
          /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: H, children: [
            /* @__PURE__ */ l.jsx(qt, { size: 14 }),
            " 新增日型"
          ] }),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-primary is-sm",
              disabled: !b || p,
              onClick: () => void x(),
              children: [
                /* @__PURE__ */ l.jsx(wa, { size: 14 }),
                " ",
                p ? "保存中…" : "保存日型配置"
              ]
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", children: M.map((g, w) => {
        const Q = v.get(g.id);
        return /* @__PURE__ */ l.jsxs(
          "div",
          {
            style: {
              padding: "14px 16px",
              borderRadius: "var(--cw-radius-md)",
              background: g.enabled ? "var(--cw-surface-muted)" : "var(--cw-bg-subtle)",
              border: "1px solid var(--cw-border)",
              opacity: g.enabled ? 1 : 0.72
            },
            children: [
              /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }, children: [
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "checkbox",
                    role: "switch",
                    className: "cw-switch",
                    checked: g.enabled,
                    onChange: (G) => S(w, { enabled: G.target.checked }),
                    title: g.enabled ? "已启用参与抽签" : "已关闭"
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { width: 150, fontWeight: 600 },
                    value: g.name,
                    onChange: (G) => S(w, { name: G.target.value })
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "select",
                  {
                    className: "cw-input",
                    style: { width: 120 },
                    value: g.group,
                    onChange: (G) => {
                      const O = G.target.value;
                      S(w, { group: O, isWork: O === "work" });
                    },
                    children: Object.keys(Pu).map((G) => /* @__PURE__ */ l.jsx("option", { value: G, children: Pu[G] }, G))
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "select",
                  {
                    className: "cw-input",
                    style: { width: 120 },
                    value: g.weekAffinity,
                    onChange: (G) => S(w, { weekAffinity: G.target.value }),
                    children: Object.keys(fy).map((G) => /* @__PURE__ */ l.jsx("option", { value: G, children: fy[G] }, G))
                  }
                ),
                /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--cw-ink-2)" }, children: [
                  "基础权重",
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "number",
                      className: "cw-input",
                      style: { width: 66 },
                      min: 0,
                      max: 20,
                      value: g.baseWeight,
                      onChange: (G) => S(w, { baseWeight: Number(G.target.value) || 0 })
                    }
                  )
                ] }),
                Q && g.enabled && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-accent", children: [
                  "明日约 ",
                  Q.probability,
                  "%"
                ] }),
                M.length > 1 && /* @__PURE__ */ l.jsx(
                  "button",
                  {
                    type: "button",
                    className: "cw-btn is-danger is-sm",
                    style: { marginLeft: "auto" },
                    onClick: () => A(w),
                    title: "删除此日型",
                    children: /* @__PURE__ */ l.jsx(Gt, { size: 13 })
                  }
                )
              ] }),
              /* @__PURE__ */ l.jsx(
                "textarea",
                {
                  className: "cw-input",
                  rows: 2,
                  style: { width: "100%", resize: "vertical", fontSize: 13 },
                  placeholder: `写给${c}的日型氛围与规划引导…`,
                  value: g.guide,
                  onChange: (G) => S(w, { guide: G.target.value })
                }
              )
            ]
          },
          g.id
        );
      }) })
    ] })
  ] });
}
const yj = [
  { id: "sleep", label: "睡眠", color: "plum", behavior: "asleep", allowFreeWake: !1, keywords: [], builtin: !0 },
  { id: "meal", label: "三餐", color: "amber", behavior: "free", allowFreeWake: !0, keywords: [], builtin: !0 },
  { id: "work", label: "工作", color: "slate", behavior: "busy", allowFreeWake: !1, keywords: [], builtin: !0 },
  { id: "commute", label: "出行", color: "slate", behavior: "busy", allowFreeWake: !1, keywords: [], builtin: !0 },
  { id: "outing", label: "外出", color: "sage", behavior: "free", allowFreeWake: !0, keywords: [], builtin: !0 },
  { id: "entertainment", label: "娱乐", color: "accent", behavior: "free", allowFreeWake: !0, keywords: [], builtin: !0 },
  { id: "personal", label: "日常", color: "teal", behavior: "free", allowFreeWake: !0, keywords: [], builtin: !0 }
];
function Cs(c) {
  const r = /^(\d{1,2}):(\d{2})$/.exec(c || "");
  return r ? Number(r[1]) * 60 + Number(r[2]) : 0;
}
function my(c) {
  const r = Math.max(0, Math.min(1440, Math.round(c)));
  if (r === 1440) return "24:00";
  const d = Math.floor(r / 60), u = r % 60;
  return `${String(d).padStart(2, "0")}:${String(u).padStart(2, "0")}`;
}
function hy(c, r = 2) {
  const d = Cs(c.start), u = Cs(c.end), p = u === 0 && d > 0 ? 1440 : u, y = Math.max(2, Math.min(6, r)), U = Math.max(y, p - d), M = [];
  for (let j = 0; j < y; j += 1) {
    const b = j === 0 ? d : Math.round(d + U * j / y), N = j === y - 1 ? p : Math.round(d + U * (j + 1) / y);
    M.push({
      start: my(b),
      end: my(Math.max(b + 1, N)),
      activity: j === 0 ? c.activity : `${c.activity}（续）`,
      category: c.category,
      location: c.location || "房间里",
      detail: j === 0 && c.detail || "",
      outfit: c.outfit || "",
      scene: c.scene || "",
      roomPose: c.roomPose || ""
    });
  }
  return M;
}
function gj({ ctx: c, initialSubTab: r, refreshDashboard: d, petDisplayName: u }) {
  const p = u || "她", [y, U] = f.useState(() => r === "day" || r === "daytypes" || r === "capabilities" || r === "rhythm" ? r : "day"), [M, j] = f.useState(null), [b, N] = f.useState(!0), [v, S] = f.useState(""), [H, A] = f.useState(""), [x, g] = f.useState(!1), [w, Q] = f.useState("today"), [G, O] = f.useState(!1), [P, ae] = f.useState(""), [_, ee] = f.useState(""), [ge, xe] = f.useState(""), [ze, ne] = f.useState([]), [le, J] = f.useState(""), [Y, h] = f.useState(null), [$, R] = f.useState("edit"), [ce, W] = f.useState(null), [je, Ce] = f.useState([]), [Se, z] = f.useState(!1), [ie, q] = f.useState(""), [Z, ke] = f.useState(""), Be = f.useRef({}), [Oe, oe] = f.useState(""), [we, Qe] = f.useState(""), [Ze, tt] = f.useState(!1), [it, me] = f.useState(""), [Le, at] = f.useState("21:30"), [Pe, kt] = f.useState("10:30,15:30,20:30"), [_t, rt] = f.useState(!1), [I, ue] = f.useState("flush"), fe = f.useCallback(async () => {
    N(!0), S("");
    try {
      const T = await c.invoke("life_overview");
      if (c.signal.aborted) return;
      j(T), at(T.rhythmConfig.lifePlanTime || "21:30"), kt(T.rhythmConfig.lifeFreeSlots || ""), rt(T.rhythmConfig.lifeFreeBusyCall === !0), ue(T.rhythmConfig.lifeSegmentNotifyMode || "flush");
    } catch (T) {
      c.signal.aborted || S(qe(T));
    } finally {
      c.signal.aborted || N(!1);
    }
  }, [c]);
  f.useEffect(() => {
    fe();
  }, [fe]);
  const Ne = w === "today" ? M?.todayPlan ?? null : M?.tomorrowPlan ?? null, _e = w === "today" ? M?.today ?? "" : M?.tomorrow ?? "", $e = f.useMemo(() => Cs(M?.nowTime || "00:00"), [M?.nowTime]), We = f.useMemo(
    () => M?.capabilities?.categories?.length ? M.capabilities.categories : yj,
    [M?.capabilities?.categories]
  ), Me = f.useMemo(
    () => new Map(We.map((T) => [T.id, T])),
    [We]
  ), bt = (T) => Me.get(T)?.label || T || "日常", L = (T) => Me.get(T)?.color || "", De = () => {
    Ne ? (ae(Ne.title), ee(Ne.mood), xe(Ne.dayType.id), ne(Ne.items.map((T) => ({ ...T })))) : (ae(""), ee("平静"), xe(M?.dayTypes.find((T) => T.enabled)?.id || "companion"), ne([
      { start: "00:00", end: "08:00", activity: "睡觉", category: "sleep", location: "床" },
      { start: "08:00", end: "12:00", activity: "上午安排", category: "personal", location: "房间里" },
      { start: "12:00", end: "13:30", activity: "吃午饭", category: "meal", location: "饭桌" },
      { start: "13:30", end: "18:30", activity: "下午自由安排", category: "entertainment", location: "房间里" },
      { start: "18:30", end: "19:30", activity: "吃晚饭", category: "meal", location: "饭桌" },
      { start: "19:30", end: "23:30", activity: "晚间陪伴", category: "entertainment", location: "屏幕边" },
      { start: "23:30", end: "24:00", activity: "睡觉", category: "sleep", location: "床" }
    ])), O(!0);
  }, xt = async () => {
    if (_e) {
      g(!0), A("");
      try {
        await c.invoke("life_save_plan", [{
          date: _e,
          dayTypeId: ge,
          title: P,
          mood: _,
          items: ze
        }]), O(!1), A(`已保存 ${_e} 的分段日程。`), await Promise.all([fe(), d()]);
      } catch (T) {
        S(qe(T));
      } finally {
        g(!1);
      }
    }
  }, Dt = async (T, re) => {
    g(!0), A("");
    try {
      const D = await c.invoke("life_request_plan", [
        T,
        re || "",
        le.trim()
      ]);
      D.delivered ? (S(""), J(""), A(`已向${p}发出 ${T} 规划邀请（推荐日型：${D.dayType}），她想好后会自动写回。`)) : (A(""), S(`未能送达 ${T} 规划邀请（宿主未确认投递），请检查实例是否在线后重试。`)), await fe();
    } catch (D) {
      S(qe(D));
    } finally {
      g(!1);
    }
  }, Qt = async (T, re, D = !1) => {
    g(!0), A("");
    try {
      await c.invoke("life_generate_template", [T, re || "", D]), h(null), A(`已按日型生成 ${T} 的完整分段日程。`), await Promise.all([fe(), d()]);
    } catch (de) {
      S(qe(de));
    } finally {
      g(!1);
    }
  }, sa = async () => {
    g(!0), A("");
    try {
      const T = await c.invoke("life_trigger_free_now", [{
        prompt: le.trim()
      }]);
      T.delivered ? (S(""), J(""), A(`已于 ${T.slot} 向${p}发出一次自由活动轻唤（已带上已启用的执行期能力工具与动作库）。`)) : (A(""), S("轻唤未能送达（宿主未确认投递），请检查实例是否在线。")), await fe();
    } catch (T) {
      S(qe(T));
    } finally {
      g(!1);
    }
  }, lt = () => {
    h(null), W(null), Ce([]), z(!1), q(""), ke("");
  }, Rt = (T, re, D, de) => {
    if (!de?.forceOpen && Y === T && $ === D) {
      lt();
      return;
    }
    O(!1), h(T), R(D), z(!1), q(""), ke(""), D === "edit" ? W({ ...re }) : D === "split" && Ce(hy(re, 2)), de?.scroll && window.requestAnimationFrame(() => {
      Be.current[T]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, ia = async (T = !1) => {
    if (!(!_e || !ce)) {
      g(!0), A("");
      try {
        const re = await c.invoke("life_adjust_segment", [{
          date: _e,
          start: ce.start,
          end: ce.end,
          activity: T ? "" : ce.activity,
          category: ce.category,
          location: ce.location,
          detail: ce.detail || "",
          outfit: ce.outfit || "",
          scene: ce.scene || "",
          roomPose: ce.roomPose || "",
          notifyCompanion: Se,
          notifyNote: ie.trim()
        }]);
        lt(), A(
          T ? `已取消 ${ce.start}–${ce.end} 的原定安排。` : `已更新 ${ce.start}–${ce.end} 时段${re.notified ? `，并已通知${p}衔接` : ""}。`
        ), await Promise.all([fe(), d()]);
      } catch (re) {
        S(qe(re));
      } finally {
        g(!1);
      }
    }
  }, Et = async (T) => {
    if (!(!_e || je.length === 0)) {
      g(!0), A("");
      try {
        const re = await c.invoke("life_split_segment", [{
          date: _e,
          start: T.start,
          end: T.end,
          segments: je.map((D) => ({
            start: D.start,
            end: D.end,
            activity: D.activity,
            category: D.category,
            location: D.location,
            detail: D.detail,
            outfit: D.outfit || void 0,
            scene: D.scene || void 0,
            roomPose: D.roomPose || void 0
          })),
          notifyCompanion: Se,
          notifyNote: ie.trim()
        }]);
        lt(), A(
          `已将 ${T.start}–${T.end} 细化为 ${je.length} 个小段${re.notified ? `，并已通知${p}衔接` : ""}。`
        ), await Promise.all([fe(), d()]);
      } catch (re) {
        S(qe(re));
      } finally {
        g(!1);
      }
    }
  }, ca = async (T) => {
    if (_e) {
      g(!0), A("");
      try {
        (await c.invoke("life_request_segment_refine", [{
          date: _e,
          start: T.start,
          end: T.end,
          prompt: Z.trim()
        }])).delivered ? (S(""), lt(), A(`已邀请${p}只针对 ${T.start}–${T.end} 这一段重新想想或拆细，不会改动其他时段。`)) : S("邀请未能送达（宿主未确认投递），请检查实例是否在线。"), await fe();
      } catch (re) {
        S(qe(re));
      } finally {
        g(!1);
      }
    }
  }, zt = async (T) => {
    if (T.preventDefault(), !(!Oe.trim() || !M)) {
      g(!0), A("");
      try {
        await c.invoke("life_log_actual", [{
          date: M.today,
          activity: Oe.trim(),
          note: we.trim(),
          remember: Ze,
          howIFelt: it.trim()
        }]), oe(""), Qe(""), me(""), tt(!1), A(Ze ? "已记入今日实录，并同步沉淀为一条记忆。" : "已记入今日实录。"), await Promise.all([fe(), d()]);
      } catch (re) {
        S(qe(re));
      } finally {
        g(!1);
      }
    }
  }, E = async (T) => {
    g(!0), A("");
    try {
      await c.invoke("life_save_day_types", [T]), A("自定义日型与基础权重已保存，动态概率已即时重算。"), await fe();
    } catch (re) {
      S(qe(re));
    } finally {
      g(!1);
    }
  }, pe = async (T) => {
    g(!0), A("");
    try {
      await c.invoke("life_save_capabilities", [T]), A("能力槽位与活动动作库已保存。"), await fe();
    } catch (re) {
      S(qe(re));
    } finally {
      g(!1);
    }
  }, be = async (T) => {
    g(!0), A("");
    try {
      await c.invoke("life_apply_preset", [
        T ? { preset: T } : {
          lifePlanTime: Le,
          lifeFreeSlots: Pe,
          lifeFreeBusyCall: _t,
          lifeSegmentNotifyMode: I
        }
      ]), A(T ? `已切换为「${M?.presets[T].label}」节奏预设。` : "节奏与自由时间设置已保存。"), await fe();
    } catch (re) {
      S(qe(re));
    } finally {
      g(!1);
    }
  };
  return b && !M ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在读取日程引擎数据…" }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    v && /* @__PURE__ */ l.jsx("div", { className: "cw-banner is-error", children: v }),
    H && /* @__PURE__ */ l.jsx("div", { className: "cw-banner", children: H }),
    /* @__PURE__ */ l.jsx("div", { className: "cw-subtabs", role: "tablist", children: [
      ["day", "今日与明日日程", dd],
      ["daytypes", "日型与动态权重", ja],
      ["capabilities", "能力与工具口子", rd],
      ["rhythm", "节奏与自由时间", Ei]
    ].map(([T, re, D]) => /* @__PURE__ */ l.jsxs(
      "button",
      {
        type: "button",
        role: "tab",
        "aria-selected": y === T,
        className: `cw-subtab${y === T ? " is-active" : ""}`,
        onClick: () => {
          U(T), O(!1);
        },
        children: [
          /* @__PURE__ */ l.jsx(D, { size: 14 }),
          " ",
          re
        ]
      },
      T
    )) }),
    y === "day" && M && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: `cw-chip${w === "today" ? " is-active" : ""}`,
              onClick: () => {
                Q("today"), O(!1), lt();
              },
              children: [
                "今天 · ",
                M.today,
                " (",
                M.todayWeekday,
                ")"
              ]
            }
          ),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: `cw-chip${w === "tomorrow" ? " is-active" : ""}`,
              onClick: () => {
                Q("tomorrow"), O(!1), lt();
              },
              children: [
                "明天 · ",
                M.tomorrow
              ]
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }, children: [
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-sm",
              disabled: x,
              onClick: () => void Qt(_e),
              children: [
                /* @__PURE__ */ l.jsx(ja, { size: 13 }),
                " 重抽模板"
              ]
            }
          ),
          G ? /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm", onClick: () => O(!1), children: "退出整天编辑" }) : /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: () => {
            lt(), De();
          }, children: [
            /* @__PURE__ */ l.jsx(oo, { size: 13 }),
            " 编辑整天"
          ] }),
          /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-icon-btn", onClick: () => void fe(), title: "刷新", children: /* @__PURE__ */ l.jsx(Oa, { size: 14 }) })
        ] })
      ] }),
      /* @__PURE__ */ l.jsx("div", { className: "cw-schedule-toolbar", children: /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }, children: [
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "text",
            className: "cw-input",
            style: { flex: 1, minWidth: 220 },
            maxLength: 200,
            placeholder: `可选小纸条：给「请${p}规划这天」或「现在轻唤一次（测口子）」附一句提示（如「试试刚接上的插件工具」）…`,
            value: le,
            onChange: (T) => J(T.target.value)
          }
        ),
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-sm",
            disabled: x,
            onClick: () => void Dt(_e),
            children: [
              /* @__PURE__ */ l.jsx(ro, { size: 13 }),
              " 请",
              p,
              "规划这天"
            ]
          }
        ),
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-primary is-sm",
            disabled: x,
            onClick: () => void sa(),
            title: `不等${p}的自由时间，现在立刻轻唤她一次（会带上已启用的能力工具与动作库）`,
            children: [
              /* @__PURE__ */ l.jsx(gd, { size: 13 }),
              " 现在轻唤一次（测口子）"
            ]
          }
        )
      ] }) }),
      Ne && Ne.items.length > 0 && /* @__PURE__ */ l.jsxs("section", { className: "cw-card", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 10 }, children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: Ne.dayType.name }),
            /* @__PURE__ */ l.jsx("b", { children: Ne.title || "今日节律" }),
            Ne.mood && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-ok", children: Ne.mood }),
            /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
              "来源：",
              Ne.source === "model" ? `${p}自主规划` : Ne.source === "manual" ? "手动编辑" : "模板兜底"
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
            w === "today" ? `此刻 ${M.nowTime} · ` : "",
            "点色块可快速定位并微调对应时段"
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-day-bar", children: [
          Ne.items.map((T, re) => {
            const D = Cs(T.start), de = Cs(T.end), Ee = Math.max(0.8, (de - D) / 1440 * 100), Ie = Y === re, Ye = L(T.category);
            return /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: `cw-day-seg ${Ye ? `tone-${Ye}` : `cat-${T.category}`}${Ie ? " is-selected" : ""}`,
                style: { width: `${Ee}%` },
                title: `点击微调：${T.start}–${T.end} ${T.activity}（${T.location}）`,
                onClick: () => Rt(re, T, "edit", { forceOpen: !0, scroll: !0 }),
                children: Ee >= 8 && /* @__PURE__ */ l.jsx("span", { className: "cw-day-seg-label", children: T.activity })
              },
              `${T.start}-${re}`
            );
          }),
          w === "today" && /* @__PURE__ */ l.jsx(
            "div",
            {
              className: "cw-day-now-marker",
              style: { left: `${$e / 1440 * 100}%` },
              title: `现在 ${M.nowTime}`
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-day-ticks", children: [
          /* @__PURE__ */ l.jsx("span", { children: "00:00" }),
          /* @__PURE__ */ l.jsx("span", { children: "06:00" }),
          /* @__PURE__ */ l.jsx("span", { children: "12:00" }),
          /* @__PURE__ */ l.jsx("span", { children: "18:00" }),
          /* @__PURE__ */ l.jsx("span", { children: "24:00" })
        ] })
      ] }),
      G ? /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
          /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
            "编辑 ",
            _e,
            " 全天日程"
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8 }, children: [
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm",
                onClick: () => ne((T) => [
                  ...T,
                  { start: "15:00", end: "16:30", activity: "新安排", category: "personal", location: "房间里" }
                ]),
                children: [
                  /* @__PURE__ */ l.jsx(qt, { size: 13 }),
                  " 新增时段"
                ]
              }
            ),
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-primary is-sm",
                disabled: x,
                onClick: () => void xt(),
                children: [
                  /* @__PURE__ */ l.jsx(wa, { size: 13 }),
                  " ",
                  x ? "保存中…" : "保存整天日程"
                ]
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 10, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsx(
            "select",
            {
              className: "cw-input",
              style: { width: 160 },
              value: ge,
              onChange: (T) => xe(T.target.value),
              children: M.dayTypes.map((T) => /* @__PURE__ */ l.jsx("option", { value: T.id, children: T.name }, T.id))
            }
          ),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              style: { flex: 1, minWidth: 160 },
              placeholder: "这一天的小标题",
              value: P,
              onChange: (T) => ae(T.target.value)
            }
          ),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              style: { width: 130 },
              placeholder: "心情底色",
              value: _,
              onChange: (T) => ee(T.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 8 }, children: ze.map((T, re) => /* @__PURE__ */ l.jsxs(
          "div",
          {
            style: {
              padding: "10px 12px",
              borderRadius: "var(--cw-radius-sm)",
              background: "var(--cw-surface-muted)",
              border: "1px solid var(--cw-border)",
              display: "grid",
              gap: 8
            },
            children: [
              /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }, children: [
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { width: 72 },
                    value: T.start,
                    onChange: (D) => ne((de) => de.map((Ee, Ie) => Ie === re ? { ...Ee, start: D.target.value } : Ee))
                  }
                ),
                /* @__PURE__ */ l.jsx("span", { children: "–" }),
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { width: 72 },
                    value: T.end,
                    onChange: (D) => ne((de) => de.map((Ee, Ie) => Ie === re ? { ...Ee, end: D.target.value } : Ee))
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { flex: 1, minWidth: 130 },
                    placeholder: "做什么",
                    value: T.activity,
                    onChange: (D) => ne((de) => de.map((Ee, Ie) => Ie === re ? { ...Ee, activity: D.target.value } : Ee))
                  }
                ),
                /* @__PURE__ */ l.jsxs(
                  "select",
                  {
                    className: "cw-input",
                    style: { width: 92 },
                    value: T.category,
                    onChange: (D) => ne((de) => de.map((Ee, Ie) => Ie === re ? { ...Ee, category: D.target.value } : Ee)),
                    children: [
                      We.map((D) => /* @__PURE__ */ l.jsx("option", { value: D.id, children: D.label }, D.id)),
                      !Me.has(T.category) && /* @__PURE__ */ l.jsx("option", { value: T.category, children: T.category })
                    ]
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { width: 110 },
                    placeholder: "地点",
                    value: T.location,
                    onChange: (D) => ne((de) => de.map((Ee, Ie) => Ie === re ? { ...Ee, location: D.target.value } : Ee))
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "button",
                  {
                    type: "button",
                    className: "cw-btn is-danger is-sm",
                    onClick: () => ne((D) => D.filter((de, Ee) => Ee !== re)),
                    children: /* @__PURE__ */ l.jsx(Gt, { size: 13 })
                  }
                )
              ] }),
              /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: [
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { flex: 2, minWidth: 160 },
                    placeholder: "细节描述（可选）",
                    value: T.detail || "",
                    onChange: (D) => ne((de) => de.map((Ee, Ie) => Ie === re ? { ...Ee, detail: D.target.value } : Ee))
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { flex: 1, minWidth: 110 },
                    placeholder: "穿着 outfit（可选）",
                    value: T.outfit || "",
                    onChange: (D) => ne((de) => de.map((Ee, Ie) => Ie === re ? { ...Ee, outfit: D.target.value } : Ee))
                  }
                ),
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    type: "text",
                    className: "cw-input",
                    style: { flex: 1, minWidth: 110 },
                    placeholder: "场景 scene（可选）",
                    value: T.scene || "",
                    onChange: (D) => ne((de) => de.map((Ee, Ie) => Ie === re ? { ...Ee, scene: D.target.value } : Ee))
                  }
                )
              ] })
            ]
          },
          re
        )) })
      ] }) : /* @__PURE__ */ l.jsxs("div", { className: "cw-schedule-split", children: [
        /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
          /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
            /* @__PURE__ */ l.jsx("h3", { className: "cw-card-title", children: "分段计划（打算，不等于完成）" }),
            /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
              Ne?.items.length ?? 0,
              " 段"
            ] })
          ] }),
          !Ne || Ne.items.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "28px 16px" }, children: Ne?.source === "pending" ? `已经邀请${p}写这一天的计划了，正在等她交回。` : `这一天还没有排定日程，可以点击上方「请${p}规划这天」或「按动态权重重抽模板」。` }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 9 }, children: Ne.items.map((T, re) => {
            const D = Cs(T.start), de = Cs(T.end), Ee = w === "today" && D <= $e && $e < de, Ie = Y === re;
            return /* @__PURE__ */ l.jsxs(
              "div",
              {
                ref: (Ye) => {
                  Be.current[re] = Ye;
                },
                className: `cw-seg-row${Ee ? " is-now" : ""}${Ie ? " is-selected" : ""}`,
                children: [
                  /* @__PURE__ */ l.jsxs("div", { className: "cw-seg-head", children: [
                    /* @__PURE__ */ l.jsxs("div", { className: "cw-seg-time-group", children: [
                      /* @__PURE__ */ l.jsxs("span", { children: [
                        T.start,
                        "–",
                        T.end
                      ] }),
                      Ee && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-ok", children: "此刻" })
                    ] }),
                    /* @__PURE__ */ l.jsxs("div", { className: "cw-seg-actions", children: [
                      /* @__PURE__ */ l.jsxs(
                        "button",
                        {
                          type: "button",
                          className: `cw-btn is-sm${Ie && $ === "edit" ? " is-primary" : " is-ghost"}`,
                          onClick: () => Rt(re, T, "edit"),
                          title: "修改或取消这一段",
                          children: [
                            /* @__PURE__ */ l.jsx(oo, { size: 12 }),
                            " 改"
                          ]
                        }
                      ),
                      /* @__PURE__ */ l.jsxs(
                        "button",
                        {
                          type: "button",
                          className: `cw-btn is-sm${Ie && $ === "split" ? " is-primary" : " is-ghost"}`,
                          onClick: () => Rt(re, T, "split"),
                          title: "将这一段拆细为多个连续小段",
                          children: [
                            /* @__PURE__ */ l.jsx(Zp, { size: 12 }),
                            " 拆细"
                          ]
                        }
                      ),
                      /* @__PURE__ */ l.jsxs(
                        "button",
                        {
                          type: "button",
                          className: `cw-btn is-sm${Ie && $ === "invite" ? " is-primary" : " is-ghost"}`,
                          onClick: () => Rt(re, T, "invite"),
                          title: `只请${p}重想或细化这一段`,
                          children: [
                            /* @__PURE__ */ l.jsx(ol, { size: 12 }),
                            " 邀改"
                          ]
                        }
                      )
                    ] })
                  ] }),
                  /* @__PURE__ */ l.jsxs("div", { className: "cw-seg-body", children: [
                    /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600, fontSize: 14.5, lineHeight: 1.4 }, children: T.activity }),
                    T.detail && /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-2)", lineHeight: 1.55 }, children: T.detail }),
                    /* @__PURE__ */ l.jsxs("div", { className: "cw-tag-row", style: { marginTop: 2 }, children: [
                      /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", style: { display: "inline-flex", alignItems: "center", gap: 5 }, children: [
                        L(T.category) && /* @__PURE__ */ l.jsx("span", { className: `cw-color-dot tone-${L(T.category)}` }),
                        bt(T.category)
                      ] }),
                      T.location && /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
                        "在 ",
                        T.location
                      ] }),
                      T.outfit && /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
                        "穿着：",
                        T.outfit
                      ] }),
                      T.scene && /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
                        "场景：",
                        T.scene
                      ] }),
                      T.roomPose && /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
                        "姿势：",
                        T.roomPose
                      ] })
                    ] })
                  ] }),
                  Ie && $ === "edit" && ce && /* @__PURE__ */ l.jsxs("div", { className: "cw-seg-inline", children: [
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }, children: [
                      /* @__PURE__ */ l.jsx("b", { style: { fontSize: 12.5 }, children: "修改这一段（相邻时段自动衔接）" }),
                      /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-ghost is-sm", onClick: lt, children: "收起" })
                    ] }),
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }, children: [
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          style: { width: 68 },
                          value: ce.start,
                          onChange: (Ye) => W((Ve) => Ve && { ...Ve, start: Ye.target.value })
                        }
                      ),
                      /* @__PURE__ */ l.jsx("span", { children: "–" }),
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          style: { width: 68 },
                          value: ce.end,
                          onChange: (Ye) => W((Ve) => Ve && { ...Ve, end: Ye.target.value })
                        }
                      ),
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          style: { flex: 1, minWidth: 120 },
                          placeholder: "活动名称",
                          value: ce.activity,
                          onChange: (Ye) => W((Ve) => Ve && { ...Ve, activity: Ye.target.value })
                        }
                      ),
                      /* @__PURE__ */ l.jsxs(
                        "select",
                        {
                          className: "cw-input",
                          style: { width: 88 },
                          value: ce.category,
                          onChange: (Ye) => W((Ve) => Ve && { ...Ve, category: Ye.target.value }),
                          children: [
                            We.map((Ye) => /* @__PURE__ */ l.jsx("option", { value: Ye.id, children: Ye.label }, Ye.id)),
                            !Me.has(ce.category) && /* @__PURE__ */ l.jsx("option", { value: ce.category, children: ce.category })
                          ]
                        }
                      ),
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          style: { width: 105 },
                          placeholder: "地点",
                          value: ce.location,
                          onChange: (Ye) => W((Ve) => Ve && { ...Ve, location: Ye.target.value })
                        }
                      )
                    ] }),
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: [
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          style: { flex: 2, minWidth: 140 },
                          placeholder: "细节描述（可选）",
                          value: ce.detail || "",
                          onChange: (Ye) => W((Ve) => Ve && { ...Ve, detail: Ye.target.value })
                        }
                      ),
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          style: { flex: 1, minWidth: 96 },
                          placeholder: "穿着 outfit",
                          value: ce.outfit || "",
                          onChange: (Ye) => W((Ve) => Ve && { ...Ve, outfit: Ye.target.value })
                        }
                      ),
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          style: { flex: 1, minWidth: 96 },
                          placeholder: "场景 scene",
                          value: ce.scene || "",
                          onChange: (Ye) => W((Ve) => Ve && { ...Ve, scene: Ye.target.value })
                        }
                      ),
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          style: { width: 100 },
                          placeholder: "房间姿势",
                          value: ce.roomPose || "",
                          onChange: (Ye) => W((Ve) => Ve && { ...Ve, roomPose: Ye.target.value })
                        }
                      )
                    ] }),
                    Ee && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 6 }, children: [
                      /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }, children: [
                        /* @__PURE__ */ l.jsx(
                          "input",
                          {
                            type: "checkbox",
                            checked: Se,
                            onChange: (Ye) => z(Ye.target.checked)
                          }
                        ),
                        "改完立刻通知",
                        p,
                        "（推一条此刻切换提醒，并附带已启用的执行期能力工具指引）"
                      ] }),
                      Se && /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "text",
                          className: "cw-input",
                          placeholder: "可选补充说明（如「顺便试试刚配的生图或房间姿势」）",
                          value: ie,
                          onChange: (Ye) => q(Ye.target.value)
                        }
                      )
                    ] }),
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }, children: [
                      /* @__PURE__ */ l.jsxs(
                        "button",
                        {
                          type: "button",
                          className: "cw-btn is-danger is-sm",
                          disabled: x,
                          onClick: () => void ia(!0),
                          children: [
                            /* @__PURE__ */ l.jsx(Gt, { size: 12 }),
                            " 取消这段"
                          ]
                        }
                      ),
                      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8 }, children: [
                        /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm", onClick: lt, children: "取消" }),
                        /* @__PURE__ */ l.jsxs(
                          "button",
                          {
                            type: "button",
                            className: "cw-btn is-primary is-sm",
                            disabled: x || !ce.activity.trim(),
                            onClick: () => void ia(!1),
                            children: [
                              /* @__PURE__ */ l.jsx(wa, { size: 12 }),
                              " ",
                              x ? "保存中…" : "保存此段"
                            ]
                          }
                        )
                      ] })
                    ] })
                  ] }),
                  Ie && $ === "split" && /* @__PURE__ */ l.jsxs("div", { className: "cw-seg-inline", children: [
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
                      /* @__PURE__ */ l.jsxs("b", { style: { fontSize: 12.5 }, children: [
                        "将 ",
                        T.start,
                        "–",
                        T.end,
                        " 拆细为多个连续小段"
                      ] }),
                      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
                        /* @__PURE__ */ l.jsxs(
                          "button",
                          {
                            type: "button",
                            className: "cw-btn is-ghost is-sm",
                            disabled: je.length >= 6,
                            onClick: () => Ce(hy(T, je.length + 1)),
                            children: [
                              /* @__PURE__ */ l.jsx(qt, { size: 12 }),
                              " 均分为 ",
                              Math.min(6, je.length + 1),
                              " 段"
                            ]
                          }
                        ),
                        /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-ghost is-sm", onClick: lt, children: "收起" })
                      ] })
                    ] }),
                    /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 7 }, children: je.map((Ye, Ve) => /* @__PURE__ */ l.jsxs(
                      "div",
                      {
                        style: {
                          padding: "8px 10px",
                          borderRadius: "var(--cw-radius-sm)",
                          background: "var(--cw-surface-muted)",
                          border: "1px solid var(--cw-border)",
                          display: "grid",
                          gap: 6
                        },
                        children: [
                          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }, children: [
                            /* @__PURE__ */ l.jsx(
                              "input",
                              {
                                type: "text",
                                className: "cw-input",
                                style: { width: 66 },
                                value: Ye.start,
                                onChange: (Nt) => Ce((Lt) => Lt.map((ht, It) => It === Ve ? { ...ht, start: Nt.target.value } : ht))
                              }
                            ),
                            /* @__PURE__ */ l.jsx("span", { children: "–" }),
                            /* @__PURE__ */ l.jsx(
                              "input",
                              {
                                type: "text",
                                className: "cw-input",
                                style: { width: 66 },
                                value: Ye.end,
                                onChange: (Nt) => Ce((Lt) => Lt.map((ht, It) => It === Ve ? { ...ht, end: Nt.target.value } : ht))
                              }
                            ),
                            /* @__PURE__ */ l.jsx(
                              "input",
                              {
                                type: "text",
                                className: "cw-input",
                                style: { flex: 1, minWidth: 110 },
                                placeholder: "小段活动",
                                value: Ye.activity,
                                onChange: (Nt) => Ce((Lt) => Lt.map((ht, It) => It === Ve ? { ...ht, activity: Nt.target.value } : ht))
                              }
                            ),
                            /* @__PURE__ */ l.jsxs(
                              "select",
                              {
                                className: "cw-input",
                                style: { width: 84 },
                                value: Ye.category,
                                onChange: (Nt) => Ce((Lt) => Lt.map((ht, It) => It === Ve ? { ...ht, category: Nt.target.value } : ht)),
                                children: [
                                  We.map((Nt) => /* @__PURE__ */ l.jsx("option", { value: Nt.id, children: Nt.label }, Nt.id)),
                                  !Me.has(Ye.category) && /* @__PURE__ */ l.jsx("option", { value: Ye.category, children: Ye.category })
                                ]
                              }
                            ),
                            /* @__PURE__ */ l.jsx(
                              "input",
                              {
                                type: "text",
                                className: "cw-input",
                                style: { width: 96 },
                                placeholder: "地点",
                                value: Ye.location,
                                onChange: (Nt) => Ce((Lt) => Lt.map((ht, It) => It === Ve ? { ...ht, location: Nt.target.value } : ht))
                              }
                            ),
                            je.length > 1 && /* @__PURE__ */ l.jsx(
                              "button",
                              {
                                type: "button",
                                className: "cw-btn is-danger is-sm",
                                onClick: () => Ce((Nt) => Nt.filter((Lt, ht) => ht !== Ve)),
                                title: "移除此子段",
                                children: /* @__PURE__ */ l.jsx(Gt, { size: 12 })
                              }
                            )
                          ] }),
                          /* @__PURE__ */ l.jsx(
                            "input",
                            {
                              type: "text",
                              className: "cw-input",
                              placeholder: "小段细节描述（可选）",
                              value: Ye.detail,
                              onChange: (Nt) => Ce((Lt) => Lt.map((ht, It) => It === Ve ? { ...ht, detail: Nt.target.value } : ht))
                            }
                          )
                        ]
                      },
                      Ve
                    )) }),
                    Ee && /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }, children: [
                      /* @__PURE__ */ l.jsx(
                        "input",
                        {
                          type: "checkbox",
                          checked: Se,
                          onChange: (Ye) => z(Ye.target.checked)
                        }
                      ),
                      "细化完立刻通知",
                      p,
                      "此刻的新安排"
                    ] }),
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8, justifyContent: "flex-end" }, children: [
                      /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm", onClick: lt, children: "取消" }),
                      /* @__PURE__ */ l.jsxs(
                        "button",
                        {
                          type: "button",
                          className: "cw-btn is-primary is-sm",
                          disabled: x || je.every((Ye) => !Ye.activity.trim()),
                          onClick: () => void Et(T),
                          children: [
                            /* @__PURE__ */ l.jsx(Zp, { size: 12 }),
                            " ",
                            x ? "保存中…" : `确认拆为 ${je.length} 段`
                          ]
                        }
                      )
                    ] })
                  ] }),
                  Ie && $ === "invite" && /* @__PURE__ */ l.jsxs("div", { className: "cw-seg-inline", children: [
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }, children: [
                      /* @__PURE__ */ l.jsxs("b", { style: { fontSize: 12.5 }, children: [
                        "只请",
                        p,
                        "重想或细化 ",
                        T.start,
                        "–",
                        T.end,
                        "（不重写整天）"
                      ] }),
                      /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-ghost is-sm", onClick: lt, children: "收起" })
                    ] }),
                    /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: [
                      "把这段细化成 2–3 个更具体的小活动",
                      "结合已启用的外部工具口子安排点有趣的",
                      "换个轻松舒服的室内节奏"
                    ].map((Ye) => /* @__PURE__ */ l.jsx(
                      "button",
                      {
                        type: "button",
                        className: "cw-chip",
                        style: { padding: "2px 9px", fontSize: 11.5 },
                        onClick: () => ke(Ye),
                        children: Ye
                      },
                      Ye
                    )) }),
                    /* @__PURE__ */ l.jsx(
                      "input",
                      {
                        type: "text",
                        className: "cw-input",
                        maxLength: 200,
                        placeholder: `可选：告诉${p}这段想怎么调整或细化…`,
                        value: Z,
                        onChange: (Ye) => ke(Ye.target.value)
                      }
                    ),
                    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8, justifyContent: "flex-end" }, children: [
                      /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm", onClick: lt, children: "取消" }),
                      /* @__PURE__ */ l.jsxs(
                        "button",
                        {
                          type: "button",
                          className: "cw-btn is-primary is-sm",
                          disabled: x,
                          onClick: () => void ca(T),
                          children: [
                            /* @__PURE__ */ l.jsx(ol, { size: 12 }),
                            " ",
                            x ? "发送中…" : `邀请${p}改这段`
                          ]
                        }
                      )
                    ] })
                  ] })
                ]
              },
              `${T.start}-${re}`
            );
          }) })
        ] }),
        /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
          /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 4 }, children: [
            /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", children: [
              /* @__PURE__ */ l.jsx(Ly, { size: 14 }),
              " 真实实录（真正做过的事）"
            ] }),
            /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
              "今日 ",
              M.todayActual.done.length,
              " 条"
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("form", { onSubmit: (T) => void zt(T), className: "cw-stack-sm", style: { padding: "12px 14px", borderRadius: "var(--cw-radius-md)", background: "var(--cw-surface-muted)", border: "1px solid var(--cw-border)" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "记一笔刚做过的事…",
                value: Oe,
                onChange: (T) => oe(T.target.value)
              }
            ),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "简短细节或收获（可选）",
                value: we,
                onChange: (T) => Qe(T.target.value)
              }
            ),
            /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--cw-ink-2)", cursor: "pointer" }, children: [
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "checkbox",
                  checked: Ze,
                  onChange: (T) => tt(T.target.checked)
                }
              ),
              "同时沉淀为一条记忆（episode）"
            ] }),
            Ze && /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "当时的感受 howIFelt（可选）",
                value: it,
                onChange: (T) => me(T.target.value)
              }
            ),
            /* @__PURE__ */ l.jsx("div", { children: /* @__PURE__ */ l.jsxs("button", { type: "submit", className: "cw-btn is-primary is-sm", disabled: x || !Oe.trim(), children: [
              /* @__PURE__ */ l.jsx(qt, { size: 13 }),
              " 记入实录"
            ] }) })
          ] }),
          M.todayActual.done.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", style: { padding: "24px 14px" }, children: "今天还没有记下真实做过的事；计划和实录分开存，绝不把计划冒充完成。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 8 }, children: M.todayActual.done.slice().reverse().map((T) => /* @__PURE__ */ l.jsxs(
            "article",
            {
              style: {
                padding: "11px 13px",
                borderRadius: "var(--cw-radius-sm)",
                background: "var(--cw-surface-muted)",
                border: "1px solid var(--cw-border)"
              },
              children: [
                /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", style: { marginBottom: 4 }, children: [
                  /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: T.hm }),
                  /* @__PURE__ */ l.jsx("b", { style: { fontSize: 13.5 }, children: T.activity }),
                  T.rememberedId && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-violet", children: "已入记忆" })
                ] }),
                T.note && /* @__PURE__ */ l.jsx("p", { className: "cw-prose", style: { fontSize: 13 }, children: T.note })
              ]
            },
            T.id
          )) })
        ] })
      ] })
    ] }),
    y === "daytypes" && M && /* @__PURE__ */ l.jsx(
      pj,
      {
        petName: p,
        dayTypes: M.dayTypes,
        tomorrow: M.tomorrow,
        tomorrowWeights: M.tomorrowWeights,
        saving: x,
        onSave: E,
        onApplyToDay: async (T, re) => {
          await Qt(T, re, !0);
        }
      }
    ),
    y === "capabilities" && M && /* @__PURE__ */ l.jsx(
      hj,
      {
        petName: p,
        capabilities: M.capabilities,
        builtinFlags: M.builtinFlags,
        saving: x,
        onSave: pe
      }
    ),
    y === "rhythm" && M && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
      /* @__PURE__ */ l.jsx("div", { className: "cw-grid-3", children: ["quiet", "daily", "lively"].map((T) => {
        const re = M.presets[T], D = M.rhythmConfig.lifeReminderPreset === T;
        return /* @__PURE__ */ l.jsxs(
          "section",
          {
            className: "cw-card cw-stack-sm",
            style: { borderColor: D ? "var(--cw-accent)" : void 0 },
            children: [
              /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 0 }, children: [
                /* @__PURE__ */ l.jsx("b", { children: re.label }),
                D && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: "当前使用" })
              ] }),
              /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-2)" }, children: re.description }),
              /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: [
                "规划时刻：",
                re.planTime,
                " · 自由档位：",
                re.freeSlots
              ] }),
              /* @__PURE__ */ l.jsx("div", { children: /* @__PURE__ */ l.jsx(
                "button",
                {
                  type: "button",
                  className: `cw-btn is-sm${D ? "" : " is-primary"}`,
                  disabled: x,
                  onClick: () => void be(T),
                  children: D ? "重新应用此预设" : `切换为「${re.label}」`
                }
              ) })
            ]
          },
          T
        );
      }) }),
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", children: [
        /* @__PURE__ */ l.jsx("h3", { className: "cw-card-title", children: "自定义规划时刻与自由档位" }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-grid-2", children: [
          /* @__PURE__ */ l.jsxs("div", { children: [
            /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12.5, marginBottom: 5 }, children: [
              "每晚请",
              p,
              "规划明天时刻（HH:MM，留空则关闭自动邀请）"
            ] }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "time",
                className: "cw-input",
                value: Le,
                onChange: (T) => at(T.target.value)
              }
            )
          ] }),
          /* @__PURE__ */ l.jsxs("div", { children: [
            /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, marginBottom: 5 }, children: "白天自由时间档位（逗号分隔 HH:MM，留空关闭）" }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "10:30,15:30,20:30",
                value: Pe,
                onChange: (T) => kt(T.target.value)
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { children: [
          /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, marginBottom: 5 }, children: "日程时段切换提醒方式（含切入入睡轻推一次，按饭点/外出等场景分流能力口子）" }),
          /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-input",
              style: { maxWidth: 420 },
              value: I,
              onChange: (T) => ue(T.target.value),
              children: [
                /* @__PURE__ */ l.jsx("option", { value: "flush", children: "到点立刻唤醒（flush · 默认，马上感知并可顺手记实录/调口子）" }),
                /* @__PURE__ */ l.jsx("option", { value: "debounce", children: "安静搭车提醒（debounce · 省额度，等下次会话一并捎带）" }),
                /* @__PURE__ */ l.jsx("option", { value: "off", children: "关闭单独时段提醒（off · 只走陪伴上下文）" })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }, children: [
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "checkbox",
              checked: _t,
              onChange: (T) => rt(T.target.checked)
            }
          ),
          "忙碌/工作时段撞上自由档位时也发一条不催促的轻报备"
        ] }),
        /* @__PURE__ */ l.jsx("div", { children: /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-primary is-sm",
            disabled: x,
            onClick: () => void be(),
            children: [
              /* @__PURE__ */ l.jsx(wa, { size: 13 }),
              " 保存自定义节奏"
            ]
          }
        ) })
      ] })
    ] })
  ] });
}
const ks = [
  {
    value: "illustrious",
    label: "wai_Illustrious (SDXL)",
    desc: "Checkpoint + CLIP Skip -2 + 双路 LoRA，二次元动漫画风主力",
    steps: 28,
    cfg: 5.5,
    sampler: "euler_ancestral",
    scheduler: "normal",
    clipType: "",
    positivePrefix: "masterpiece, best quality, newest, absurdres",
    negative: "worst quality, low quality, bad anatomy, bad hands, extra digits, blurry, watermark",
    useRefs: !1,
    promptMode: "direct",
    promptGuide: "写 Danbooru 英文短 tag，逗号分隔（如 1girl, solo, looking at viewer, warm sunlight），勿写中文句子，也无需手写质量词与 LoRA 激活词。"
  },
  {
    value: "anima",
    label: "Anima",
    desc: "UNET + Qwen3 0.6B (cosmos) + Qwen VAE，二次元人物 LoRA 细腻度极佳",
    steps: 24,
    cfg: 4,
    sampler: "er_sde",
    scheduler: "simple",
    clipType: "cosmos",
    positivePrefix: "masterpiece, best quality",
    negative: "worst quality, low quality, bad anatomy, watermark, blurry",
    useRefs: !1,
    promptMode: "direct",
    promptGuide: "写英文动漫短语或 tag，突出神态、动作、服饰与光影氛围，无需手写质量词与 LoRA 激活词。"
  },
  {
    value: "krea2",
    label: "Krea2 (Turbo / Raw)",
    desc: "UNET/GGUF + Qwen3VL (krea2)，Turbo 仅需 8 步 cfg=1 极速出图",
    steps: 8,
    cfg: 1,
    sampler: "euler",
    scheduler: "simple",
    clipType: "krea2",
    positivePrefix: "",
    negative: "",
    useRefs: !1,
    promptMode: "direct",
    promptGuide: "用流畅的英文自然语言段落描写主体动作、服装、环境、构图与光线，不要堆砌 tag 汤，无需手写 LoRA 激活词。"
  },
  {
    value: "moss",
    label: "MOSS-Image (Base / SFT)",
    desc: "5B DiT + Qwen3.5 (moss_image) + Flux2 VAE，中英双语与构图极强",
    steps: 25,
    cfg: 2.5,
    sampler: "er_sde",
    scheduler: "simple",
    clipType: "moss_image",
    positivePrefix: "",
    negative: "nsfw, worst quality, bad anatomy, watermark, jpeg artifact",
    useRefs: !1,
    promptMode: "direct",
    promptGuide: "用流畅自然语言描写完整画面、材质与光影（英文优先，中文亦可），勿堆砌 masterpiece/8k 等标签，无需手写 LoRA 激活词。"
  },
  {
    value: "qwen",
    label: "Qwen-Image 2.1",
    desc: "Turbo 8 步蒸馏，原生支持多张素材库参考图直出与编辑（无需 LoRA 也能还原人物服饰）",
    steps: 8,
    cfg: 1,
    sampler: "euler",
    scheduler: "simple",
    clipType: "qwen_image",
    positivePrefix: "",
    negative: "",
    useRefs: !0,
    promptMode: "append_desc",
    promptGuide: "用清晰具体的中/英文自然语言描写场景、新姿势、表情与构图（多图参考时由系统自动附带参考图映射）。"
  },
  {
    value: "custom",
    label: "自定义工作流 JSON（通用）",
    desc: "导入任意 ComfyUI 工作流 JSON，兼容 Flux / Z-Image / SD3.5 等未来任意模型",
    steps: 20,
    cfg: 4,
    sampler: "euler",
    scheduler: "simple",
    clipType: "",
    positivePrefix: "",
    negative: "",
    useRefs: !0,
    promptMode: "direct",
    promptGuide: "按该自定义工作流适配的模型习惯描写完整画面（主体、动作、场景与光线）。"
  }
];
function xn(c, r) {
  const d = ks.find((u) => u.value === c) ?? ks[0];
  return {
    name: r,
    backend: "comfyui",
    endpoint: "",
    model: "",
    requestStyle: "auto",
    refMode: "none",
    size: "1024x1024",
    maxRefs: d.useRefs ? 4 : 0,
    timeoutSec: 300,
    extraBody: "",
    extraHeaders: "",
    watermark: !1,
    comfyUrl: "http://127.0.0.1:8188",
    comfyArch: c,
    comfyWorkflow: "",
    comfyDefaultModel: "",
    comfyClip: "",
    comfyClipType: d.clipType,
    comfyVae: "",
    comfySteps: d.steps,
    comfyCfg: d.cfg,
    comfySampler: d.sampler,
    comfyScheduler: d.scheduler,
    comfyPositivePrefix: d.positivePrefix,
    comfyNegative: d.negative,
    comfyUseRefs: d.useRefs,
    comfyPromptMode: d.promptMode,
    comfyPromptGuide: d.promptGuide,
    comfyDefaultLoras: []
  };
}
const py = [
  { key: "comfy-qwen", label: "本地 ComfyUI · Qwen-Image 2.1（支持参考图）", profile: xn("qwen", "本地 · Qwen-Image 2.1") },
  { key: "comfy-krea2", label: "本地 ComfyUI · Krea2 Turbo", profile: xn("krea2", "本地 · Krea2 Turbo") },
  { key: "comfy-anima", label: "本地 ComfyUI · Anima", profile: xn("anima", "本地 · Anima") },
  { key: "comfy-moss", label: "本地 ComfyUI · MOSS-Image", profile: xn("moss", "本地 · MOSS-Image") },
  { key: "comfy-illustrious", label: "本地 ComfyUI · wai_Illustrious (SDXL)", profile: xn("illustrious", "本地 · wai_Illustrious") },
  { key: "comfy-custom", label: "本地 ComfyUI · 自定义工作流 JSON", profile: xn("custom", "本地 · 自定义工作流") }
], yy = "__cw_manual__";
function wn({
  value: c,
  options: r,
  emptyLabel: d = "（未选择）",
  placeholder: u,
  onChange: p
}) {
  const [y, U] = f.useState(!1), M = c.trim(), j = r.length > 0;
  return y || !j || !!M && !r.includes(M) ? /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4, alignItems: "center", minWidth: 0 }, children: [
    /* @__PURE__ */ l.jsx(
      "input",
      {
        type: "text",
        className: "cw-input",
        style: { flex: 1, minWidth: 0 },
        placeholder: u,
        value: c,
        onChange: (N) => p(N.target.value)
      }
    ),
    j && /* @__PURE__ */ l.jsx(
      "button",
      {
        type: "button",
        className: "cw-btn is-ghost is-sm",
        style: { padding: "4px 7px", fontSize: 11.5 },
        onClick: () => U(!1),
        children: "列表"
      }
    )
  ] }) : /* @__PURE__ */ l.jsxs(
    "select",
    {
      className: "cw-input",
      value: M,
      onChange: (N) => {
        if (N.target.value === yy) {
          U(!0);
          return;
        }
        p(N.target.value);
      },
      children: [
        /* @__PURE__ */ l.jsx("option", { value: "", children: d }),
        r.map((N) => /* @__PURE__ */ l.jsx("option", { value: N, children: N }, N)),
        /* @__PURE__ */ l.jsx("option", { value: yy, children: "✎ 手动输入…" })
      ]
    }
  );
}
function gy(c, r) {
  const d = [...r.unets, ...r.ggufUnets], u = (p, y) => p.find((U) => y.test(U)) ?? "";
  return c === "illustrious" ? {
    comfyDefaultModel: u(r.checkpoints, /wai|illustrious|sdxl/i) || r.checkpoints[0] || "",
    comfyClip: "",
    comfyClipType: "",
    comfyVae: u(r.vaes, /sdxl/i) || ""
  } : c === "anima" ? {
    comfyDefaultModel: u(d, /anima/i) || "",
    comfyClip: u(r.clips, /qwen_?3_?06b|0\.6b|anima/i) || "",
    comfyClipType: "cosmos",
    comfyVae: u(r.vaes, /qwen_image_vae\.safetensors$/i) || u(r.vaes, /qwen/i) || ""
  } : c === "krea2" ? {
    comfyDefaultModel: u(d, /krea2.*turbo/i) || u(d, /krea2/i) || "",
    comfyClip: u(r.clips, /qwen3vl_?4b/i) || u(r.clips, /qwen3vl/i) || "",
    comfyClipType: "krea2",
    comfyVae: u(r.vaes, /qwen_image_vae\.safetensors$/i) || u(r.vaes, /qwen/i) || ""
  } : c === "moss" ? {
    comfyDefaultModel: u(d, /moss.*base/i) || u(d, /moss/i) || "",
    comfyClip: u(r.clips, /qwen3\.?5/i) || "",
    comfyClipType: "moss_image",
    comfyVae: u(r.vaes, /flux2.*vae/i) || ""
  } : c === "qwen" ? {
    comfyDefaultModel: u(d, /qwen.*image.*2\.?1/i) || u(d, /qwen.*image/i) || "",
    comfyClip: u(r.clips, /qwen3vl_?8b/i) || u(r.clips, /qwen3vl/i) || "",
    comfyClipType: "qwen_image",
    comfyVae: u(r.vaes, /qwen.*2\.?1.*vae/i) || u(r.vaes, /qwen.*vae/i) || ""
  } : {};
}
function vj({
  profile: c,
  probe: r,
  probing: d,
  workflows: u,
  onPatch: p,
  onProbe: y,
  onFreeVram: U,
  onImportWorkflow: M,
  onDeleteWorkflow: j,
  onPickWorkflowFile: b
}) {
  const [N, v] = f.useState(""), [S, H] = f.useState(!1), [A, x] = f.useState(""), [g, w] = f.useState(""), [Q, G] = f.useState(!1), [O, P] = f.useState(null), ae = c.comfyArch || "qwen", _ = ks.find((Y) => Y.value === ae) ?? ks[0], ee = c.comfyUrl || "http://127.0.0.1:8188", ge = ae === "illustrious" ? r?.checkpoints ?? [] : [...r?.unets ?? [], ...r?.ggufUnets ?? []], xe = c.comfyDefaultLoras ?? [], ze = (Y) => {
    const h = ks.find((R) => R.value === Y) ?? ks[0], $ = r?.online ? gy(Y, r) : {};
    p({
      comfyArch: Y,
      comfySteps: h.steps,
      comfyCfg: h.cfg,
      comfySampler: h.sampler,
      comfyScheduler: h.scheduler,
      comfyClipType: h.clipType,
      comfyPositivePrefix: h.positivePrefix,
      comfyNegative: h.negative,
      comfyUseRefs: h.useRefs,
      comfyPromptMode: h.promptMode,
      comfyPromptGuide: h.promptGuide,
      maxRefs: h.useRefs ? 4 : 0,
      ...$
    });
  }, ne = async () => {
    const Y = await y(ee);
    if (Y?.online) {
      const h = gy(ae, Y);
      Object.values(h).some(Boolean) && p(h);
    }
  }, le = async (Y) => {
    G(!0), P(null);
    try {
      const h = await M({
        name: A.trim() || void 0,
        jsonText: Y ? void 0 : g.trim(),
        filePath: Y,
        comfyUrl: ee
      });
      p({ comfyWorkflow: h.workflow.id }), P({
        ok: !0,
        text: `已导入「${h.workflow.name}」（${h.convertedFromUi ? "已从画布 UI 自动转为 API" : "API 格式"}，${h.workflow.summary.nodeCount} 个节点，识别架构：${h.workflow.arch}）并自动绑定到当前档案。`
      }), x(""), w("");
    } catch (h) {
      P({ ok: !1, text: h instanceof Error ? h.message : String(h) });
    } finally {
      G(!1);
    }
  }, J = (Y, h) => {
    const $ = xe.map((R, ce) => ce === Y ? { ...R, ...h } : R);
    p({ comfyDefaultLoras: $ });
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 11 }, children: [
    /* @__PURE__ */ l.jsxs(
      "div",
      {
        className: "cw-stack-sm",
        style: {
          padding: "10px 12px",
          borderRadius: "var(--cw-radius-sm)",
          background: "var(--cw-surface-muted)",
          border: "1px solid var(--cw-border)",
          gap: 8
        },
        children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsx(Hy, { size: 14 }),
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "本地 ComfyUI 地址：" }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                style: { width: 220 },
                placeholder: "http://127.0.0.1:8188",
                value: ee,
                onChange: (Y) => p({ comfyUrl: Y.target.value })
              }
            ),
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm",
                disabled: d,
                onClick: () => void y(ee),
                children: [
                  /* @__PURE__ */ l.jsx(Oa, { size: 12 }),
                  " ",
                  d ? "探测中…" : "探测本机模型"
                ]
              }
            ),
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-ghost is-sm",
                disabled: d,
                title: "根据当前所选架构，自动从本机已装模型里填入匹配的 UNET / CLIP / VAE",
                onClick: () => void ne(),
                children: [
                  /* @__PURE__ */ l.jsx(ja, { size: 12 }),
                  " 一键匹配本机模型"
                ]
              }
            ),
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-ghost is-sm",
                onClick: async () => {
                  const Y = await U(ee);
                  v(Y.note);
                },
                children: [
                  /* @__PURE__ */ l.jsx(gd, { size: 12 }),
                  " 释放显存"
                ]
              }
            )
          ] }),
          r && /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: r.online ? "var(--cw-sage)" : "var(--cw-rose)" }, children: r.online ? `● 在线 · ComfyUI ${r.comfyVersion || ""} · ${r.gpuName || "GPU"}${r.vramTotal ? `（可用 ${(Number(r.vramFree ?? 0) / 1024 ** 3).toFixed(1)} / ${(r.vramTotal / 1024 ** 3).toFixed(1)} GB）` : ""} · 已发现 ${r.checkpoints.length} Checkpoint / ${r.unets.length + r.ggufUnets.length} UNET / ${r.clips.length} CLIP / ${r.vaes.length} VAE / ${r.loras.length} LoRA` : `○ 未连接：${r.error || "请确认 ComfyUI 已启动"}` }),
          N && /* @__PURE__ */ l.jsx("div", { className: "cw-time", children: N })
        ]
      }
    ),
    /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "档案显示名" }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "text",
            className: "cw-input",
            value: c.name,
            onChange: (Y) => p({ name: Y.target.value })
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "本地模型架构" }),
        /* @__PURE__ */ l.jsx(
          "select",
          {
            className: "cw-input",
            value: ae,
            onChange: (Y) => ze(Y.target.value),
            children: ks.map((Y) => /* @__PURE__ */ l.jsx("option", { value: Y.value, children: Y.label }, Y.value))
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "默认出图尺寸" }),
        /* @__PURE__ */ l.jsx(
          wd,
          {
            value: c.size,
            onChange: (Y) => p({ size: Y })
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsx("div", { className: "cw-time", style: { marginTop: -6 }, children: _.desc }),
    ae !== "custom" && /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: ae === "illustrious" ? "Checkpoint 主模型" : "UNET / Diffusion 主模型" }),
        /* @__PURE__ */ l.jsx(
          wn,
          {
            value: c.comfyDefaultModel || "",
            options: ge,
            emptyLabel: "请选择主模型…",
            placeholder: ae === "illustrious" ? "如 waiIllustriousSDXL_v170.safetensors" : "如 qwen_image_2.1_turbo_int8_convrot.safetensors",
            onChange: (Y) => p({ comfyDefaultModel: Y })
          }
        )
      ] }),
      ae !== "illustrious" && /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "CLIP 文本编码器" }),
        /* @__PURE__ */ l.jsx(
          wn,
          {
            value: c.comfyClip || "",
            options: r?.clips ?? [],
            emptyLabel: "请选择文本编码器…",
            placeholder: "如 qwen3vl_8b_int8_convrot.safetensors",
            onChange: (Y) => p({ comfyClip: Y })
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: ae === "illustrious" ? "外置 VAE（留空用 Checkpoint 自带）" : "VAE 模型" }),
        /* @__PURE__ */ l.jsx(
          wn,
          {
            value: c.comfyVae || "",
            options: r?.vaes ?? [],
            emptyLabel: ae === "illustrious" ? "使用 Checkpoint 自带 VAE" : "请选择 VAE…",
            placeholder: "如 qwen_image_2.1_vae_bf16.safetensors",
            onChange: (Y) => p({ comfyVae: Y })
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "步数 (Steps)" }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "number",
            className: "cw-input",
            min: 1,
            max: 120,
            value: c.comfySteps ?? _.steps,
            onChange: (Y) => p({ comfySteps: Math.max(1, Math.min(120, Number(Y.target.value) || _.steps)) })
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "引导系数 (CFG)" }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "number",
            className: "cw-input",
            min: 0,
            max: 30,
            step: 0.5,
            value: c.comfyCfg ?? _.cfg,
            onChange: (Y) => p({ comfyCfg: Math.max(0, Math.min(30, Number(Y.target.value))) })
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "采样器" }),
        /* @__PURE__ */ l.jsx(
          wn,
          {
            value: c.comfySampler || _.sampler,
            options: r?.samplers ?? [],
            emptyLabel: "euler",
            placeholder: "euler / er_sde / euler_ancestral",
            onChange: (Y) => p({ comfySampler: Y })
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "调度器" }),
        /* @__PURE__ */ l.jsx(
          wn,
          {
            value: c.comfyScheduler || _.scheduler,
            options: r?.schedulers ?? [],
            emptyLabel: "simple",
            placeholder: "simple / normal / beta",
            onChange: (Y) => p({ comfyScheduler: Y })
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "超时（秒）" }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "number",
            className: "cw-input",
            min: 30,
            max: 900,
            value: c.timeoutSec || 300,
            onChange: (Y) => p({ timeoutSec: Math.max(30, Math.min(900, Number(Y.target.value) || 300)) })
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "minmax(220px, 280px) 1fr", gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "本地提示词组装方式" }),
        /* @__PURE__ */ l.jsxs(
          "select",
          {
            className: "cw-input",
            value: c.comfyPromptMode ?? _.promptMode,
            onChange: (Y) => p({ comfyPromptMode: Y.target.value }),
            children: [
              /* @__PURE__ */ l.jsx("option", { value: "direct", children: "自由直写（仅自动补 LoRA 激活词与前缀，不硬塞人物/服饰描述）" }),
              /* @__PURE__ */ l.jsx("option", { value: "append_desc", children: "自动补描述（同时拼入选中人物/服饰/场景的外观描述）" })
            ]
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "给角色看的写词风格指引（切换此档案时自动告知角色）" }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "text",
            className: "cw-input",
            placeholder: _.promptGuide,
            value: c.comfyPromptGuide ?? "",
            onChange: (Y) => p({ comfyPromptGuide: Y.target.value })
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "档案默认正面质量/风格前缀（可选）" }),
        /* @__PURE__ */ l.jsx(
          "textarea",
          {
            className: "cw-input",
            rows: 2,
            placeholder: "如 masterpiece, best quality",
            value: c.comfyPositivePrefix ?? "",
            onChange: (Y) => p({ comfyPositivePrefix: Y.target.value })
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "档案默认负面提示词（Negative）" }),
        /* @__PURE__ */ l.jsx(
          "textarea",
          {
            className: "cw-input",
            rows: 2,
            placeholder: "如 worst quality, low quality, bad anatomy",
            value: c.comfyNegative ?? "",
            onChange: (Y) => p({ comfyNegative: Y.target.value })
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "checkbox",
            checked: c.comfyUseRefs ?? _.useRefs,
            onChange: (Y) => p({ comfyUseRefs: Y.target.checked, maxRefs: Y.target.checked ? Math.max(1, c.maxRefs || 4) : 0 })
          }
        ),
        /* @__PURE__ */ l.jsx("span", { children: "传入素材库参考图（Qwen-Image 2.1 原生多图参考，或带 LoadImage 槽位的自定义工作流）" })
      ] }),
      (c.comfyUseRefs ?? _.useRefs) && /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { color: "var(--cw-ink-3)" }, children: "最多张数：" }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "number",
            className: "cw-input",
            style: { width: 64 },
            min: 1,
            max: 10,
            value: c.maxRefs || 4,
            onChange: (Y) => p({ maxRefs: Math.max(1, Math.min(10, Number(Y.target.value) || 4)) })
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs(
      "div",
      {
        className: "cw-stack-sm",
        style: {
          padding: "10px 12px",
          borderRadius: "var(--cw-radius-sm)",
          background: "var(--cw-surface-muted)",
          border: "1px solid var(--cw-border)",
          gap: 8
        },
        children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsxs("div", { children: [
              /* @__PURE__ */ l.jsxs("span", { style: { fontSize: 12, fontWeight: 600 }, children: [
                "档案常驻画风 / 辅助 LoRA（可选，共 ",
                xe.length,
                " 个）"
              ] }),
              /* @__PURE__ */ l.jsx("div", { className: "cw-time", children: "人物与服饰的专属 LoRA 请在「衣柜与素材库」对应卡片中绑定，画谁自动挂谁；此处只放本档案每次都想叠加的画风或光影 LoRA。" })
            ] }),
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm",
                onClick: () => p({ comfyDefaultLoras: [...xe, { file: "", strength: 0.8, trigger: "" }] }),
                children: [
                  /* @__PURE__ */ l.jsx(qt, { size: 12 }),
                  " 添加常驻 LoRA"
                ]
              }
            )
          ] }),
          xe.map((Y, h) => /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "1.6fr 78px 1fr auto", gap: 6, alignItems: "center" }, children: [
            /* @__PURE__ */ l.jsx(
              wn,
              {
                value: Y.file,
                options: r?.loras ?? [],
                emptyLabel: "选择本机 LoRA…",
                placeholder: "LoRA 文件名（.safetensors）",
                onChange: ($) => J(h, { file: $ })
              }
            ),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "number",
                className: "cw-input",
                step: 0.05,
                min: -2,
                max: 3,
                title: "权重",
                value: Y.strength ?? 0.8,
                onChange: ($) => J(h, { strength: Number($.target.value) })
              }
            ),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "可选触发词",
                value: Y.trigger ?? "",
                onChange: ($) => J(h, { trigger: $.target.value })
              }
            ),
            /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-ghost is-sm",
                title: "删除此条",
                onClick: () => p({ comfyDefaultLoras: xe.filter(($, R) => R !== h) }),
                children: /* @__PURE__ */ l.jsx(Gt, { size: 12 })
              }
            )
          ] }, h))
        ]
      }
    ),
    /* @__PURE__ */ l.jsxs(
      "div",
      {
        className: "cw-stack-sm",
        style: {
          padding: "10px 12px",
          borderRadius: "var(--cw-radius-sm)",
          background: "var(--cw-surface-muted)",
          border: "1px solid var(--cw-border)",
          gap: 8
        },
        children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6 }, children: [
              /* @__PURE__ */ l.jsx(B1, { size: 14 }),
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "自定义工作流 JSON（可选，覆盖内置架构管线）" })
            ] }),
            /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-sm", onClick: () => H((Y) => !Y), children: S ? "收起导入器" : "导入新工作流 JSON" })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsxs(
              "select",
              {
                className: "cw-input",
                style: { flex: 1, minWidth: 220 },
                value: c.comfyWorkflow || "",
                onChange: (Y) => p({ comfyWorkflow: Y.target.value }),
                children: [
                  /* @__PURE__ */ l.jsx("option", { value: "", children: "（留空 · 使用上面选定架构的内置管线）" }),
                  u.map((Y) => /* @__PURE__ */ l.jsxs("option", { value: Y.id, children: [
                    Y.name,
                    "（",
                    Y.arch,
                    " · ",
                    Y.summary.nodeCount,
                    " 节点）"
                  ] }, Y.id))
                ]
              }
            ),
            c.comfyWorkflow && u.some((Y) => Y.id === c.comfyWorkflow) && /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-danger is-sm",
                onClick: async () => {
                  const Y = c.comfyWorkflow;
                  await j(Y), p({ comfyWorkflow: "" });
                },
                children: [
                  /* @__PURE__ */ l.jsx(Gt, { size: 12 }),
                  " 删除该工作流"
                ]
              }
            )
          ] }),
          S && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 8, paddingTop: 6, borderTop: "1px dashed var(--cw-border)" }, children: [
            /* @__PURE__ */ l.jsxs("div", { className: "cw-time", children: [
              "支持 ComfyUI「文件 → 导出 (API)」的 JSON，以及常规画布 UI JSON 自动转换（自动识别正负编码、尺寸、Seed、LoRA 与 LoadImage，也支持 ",
              /* @__PURE__ */ l.jsx("code", { children: "{{prompt}}" }),
              " / ",
              /* @__PURE__ */ l.jsx("code", { children: "{{negative}}" }),
              " / ",
              /* @__PURE__ */ l.jsx("code", { children: "{{seed}}" }),
              " 等占位符）。"
            ] }),
            /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }, children: [
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  style: { flex: 1, minWidth: 180 },
                  placeholder: "工作流名称（留空则按文件名命名）",
                  value: A,
                  onChange: (Y) => x(Y.target.value)
                }
              ),
              b && /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-sm",
                  disabled: Q,
                  onClick: async () => {
                    const Y = await b();
                    Y && await le(Y);
                  },
                  children: [
                    /* @__PURE__ */ l.jsx(md, { size: 12 }),
                    " 从本地选择 .json 文件"
                  ]
                }
              )
            ] }),
            /* @__PURE__ */ l.jsx(
              "textarea",
              {
                className: "cw-input",
                rows: 4,
                placeholder: "或者直接把 ComfyUI 导出的 API / UI 工作流 JSON 粘贴到这里…",
                value: g,
                onChange: (Y) => w(Y.target.value)
              }
            ),
            /* @__PURE__ */ l.jsx("div", { style: { display: "flex", justifyContent: "flex-end" }, children: /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-primary is-sm",
                disabled: Q || !g.trim(),
                onClick: () => void le(),
                children: Q ? "解析导入中…" : "解析并保存工作流"
              }
            ) })
          ] }),
          O && /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: O.ok ? "var(--cw-sage)" : "var(--cw-rose)" }, children: O.text })
        ]
      }
    )
  ] });
}
const ed = [
  {
    key: "volces",
    label: "火山方舟 Seedream",
    profile: {
      name: "火山方舟 · Seedream",
      backend: "cloud",
      endpoint: "https://ark.cn-beijing.volces.com/api/v3",
      model: "doubao-seedream-4-0-250828",
      requestStyle: "openai",
      refMode: "json",
      size: "1024x1024",
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: "",
      extraHeaders: "",
      apiKeyEnv: "ARK_API_KEY",
      watermark: !1
    }
  },
  {
    key: "openai",
    label: "OpenAI 官方 GPT Image",
    profile: {
      name: "OpenAI · GPT Image",
      backend: "cloud",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-image-1",
      requestStyle: "openai",
      refMode: "edits",
      size: "1024x1024",
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: "",
      extraHeaders: "",
      apiKeyEnv: "OPENAI_API_KEY",
      watermark: !1
    }
  },
  {
    key: "relay-images",
    label: "OpenAI 兼容中转（images）",
    profile: {
      name: "中转站 · Images",
      backend: "cloud",
      endpoint: "https://your-relay.example.com/v1",
      model: "gpt-image-1",
      requestStyle: "auto",
      refMode: "auto",
      size: "1024x1024",
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: "",
      extraHeaders: "",
      apiKeyEnv: "STUDIO_IMGGEN_API_KEY",
      watermark: !1
    }
  },
  {
    key: "relay-chat",
    label: "中转站多模态（chat）",
    profile: {
      name: "中转站 · Chat 多模态出图",
      backend: "cloud",
      endpoint: "https://your-relay.example.com/v1",
      model: "gemini-2.5-flash-image-preview",
      requestStyle: "chat",
      refMode: "json",
      size: "1024x1024",
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: "",
      extraHeaders: "",
      apiKeyEnv: "STUDIO_IMGGEN_API_KEY",
      watermark: !1
    }
  },
  {
    key: "gemini",
    label: "Google Gemini 原生",
    profile: {
      name: "Google · Gemini Image",
      backend: "cloud",
      endpoint: "https://generativelanguage.googleapis.com/v1beta",
      model: "gemini-2.5-flash-image-preview",
      requestStyle: "gemini",
      refMode: "json",
      size: "1:1",
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: "",
      extraHeaders: "",
      apiKeyEnv: "GEMINI_API_KEY",
      watermark: !1
    }
  },
  {
    key: "dashscope",
    label: "阿里百炼 DashScope",
    profile: {
      name: "阿里百炼 · Qwen/Wanx",
      backend: "cloud",
      endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      model: "qwen-image-plus",
      requestStyle: "openai",
      refMode: "json",
      size: "1024*1024",
      maxRefs: 4,
      timeoutSec: 120,
      extraBody: "",
      extraHeaders: "",
      apiKeyEnv: "DASHSCOPE_API_KEY",
      watermark: !1
    }
  },
  {
    key: "siliconflow",
    label: "硅基流动 SiliconFlow",
    profile: {
      name: "硅基流动 · Kolors/Qwen",
      backend: "cloud",
      endpoint: "https://api.siliconflow.cn/v1",
      model: "Kwai-Kolors/Kolors",
      requestStyle: "siliconflow",
      refMode: "json",
      size: "1024x1024",
      maxRefs: 4,
      timeoutSec: 120,
      extraBody: "",
      extraHeaders: "",
      apiKeyEnv: "SILICONFLOW_API_KEY",
      watermark: !1
    }
  },
  {
    key: "task",
    label: "异步任务接口（/v1/tasks）",
    profile: {
      name: "异步任务生图接口",
      backend: "cloud",
      endpoint: "https://api.65535.space/v1",
      model: "gpt-image-1",
      requestStyle: "task",
      refMode: "json",
      size: "1024x1024",
      maxRefs: 6,
      timeoutSec: 180,
      extraBody: "",
      extraHeaders: "",
      watermark: !1
    }
  },
  {
    key: "template",
    label: "完全自定义 JSON 模板",
    profile: {
      name: "自定义云端接口",
      backend: "cloud",
      endpoint: "https://custom-api.example.com/generate",
      model: "custom-model",
      requestStyle: "template",
      refMode: "json",
      size: "1024x1024",
      maxRefs: 4,
      timeoutSec: 120,
      extraBody: `{
  "model": "{{model}}",
  "prompt": "{{prompt}}",
  "size": "{{size}}",
  "images": {{refs_json}}
}`,
      extraHeaders: "",
      watermark: !1
    }
  }
], xj = [
  { value: "auto", label: "自动识别（推荐）" },
  { value: "openai", label: "OpenAI / 火山 / 百炼（images）" },
  { value: "chat", label: "OpenAI Chat 多模态（/chat/completions）" },
  { value: "gemini", label: "Google Gemini 原生（:generateContent）" },
  { value: "siliconflow", label: "硅基流动（image_size）" },
  { value: "task", label: "异步任务轮询（/v1/tasks）" },
  { value: "template", label: "完全自定义 JSON 模板" }
], wj = [
  { value: "auto", label: "自动判断（推荐）" },
  { value: "edits", label: "multipart 上传（/images/edits）" },
  { value: "json", label: "JSON 内联（image / inline_data）" },
  { value: "none", label: "不传参考图（纯文字生图）" }
], vy = "__cw_custom_size__", ag = [
  {
    label: "像素尺寸（OpenAI / 火山 / 百炼 / 中转通用）",
    items: [
      { value: "1024x1024", label: "1024×1024 · 1:1 方形（通用）" },
      { value: "1280x1280", label: "1280×1280 · 1:1 高清（火山推荐）" },
      { value: "1024x1360", label: "1024×1360 · 3:4 竖版人像" },
      { value: "1360x1024", label: "1360×1024 · 4:3 横版场景" },
      { value: "1024x1536", label: "1024×1536 · 2:3 竖版全身（OpenAI）" },
      { value: "1536x1024", label: "1536×1024 · 3:2 横版（OpenAI）" },
      { value: "960x1696", label: "960×1696 · 9:16 手机竖屏" },
      { value: "1696x960", label: "1696×960 · 16:9 电脑宽屏" },
      { value: "2048x2048", label: "2048×2048 · 2K 方形" }
    ]
  },
  {
    label: "画幅比例（Gemini 原生适用）",
    items: [
      { value: "1:1", label: "1:1 方形" },
      { value: "3:4", label: "3:4 竖版" },
      { value: "4:3", label: "4:3 横版" },
      { value: "9:16", label: "9:16 竖屏" },
      { value: "16:9", label: "16:9 横屏" }
    ]
  }
], xy = new Set(ag.flatMap((c) => c.items.map((r) => r.value)));
function wd({
  value: c,
  emptyLabel: r,
  placeholder: d = "如 1024x1024 或 3:4",
  onChange: u
}) {
  const [p, y] = f.useState(!1), U = c.trim();
  return p || !!U && !xy.has(U) ? /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4, alignItems: "center", minWidth: 0 }, children: [
    /* @__PURE__ */ l.jsx(
      "input",
      {
        type: "text",
        className: "cw-input",
        style: { flex: 1, minWidth: 0 },
        placeholder: d,
        value: c,
        onChange: (j) => u(j.target.value)
      }
    ),
    /* @__PURE__ */ l.jsx(
      "button",
      {
        type: "button",
        className: "cw-btn is-ghost is-sm",
        style: { padding: "4px 7px", fontSize: 11.5 },
        title: "切回常用尺寸预设下拉",
        onClick: () => {
          y(!1), xy.has(U) || u(r ? "" : "1024x1024");
        },
        children: "预设"
      }
    )
  ] }) : /* @__PURE__ */ l.jsxs(
    "select",
    {
      className: "cw-input",
      value: U,
      onChange: (j) => {
        const b = j.target.value;
        if (b === vy) {
          y(!0);
          return;
        }
        u(b);
      },
      children: [
        r && /* @__PURE__ */ l.jsx("option", { value: "", children: r }),
        ag.map((j) => /* @__PURE__ */ l.jsx("optgroup", { label: j.label, children: j.items.map((b) => /* @__PURE__ */ l.jsx("option", { value: b.value, children: b.label }, b.value)) }, j.label)),
        /* @__PURE__ */ l.jsx("option", { value: vy, children: "✎ 自定义输入尺寸…" })
      ]
    }
  );
}
function jj({
  settings: c,
  profileKeyMasks: r,
  profileKeyStatuses: d,
  comfyWorkflows: u = [],
  comfyProbe: p = null,
  comfyProbing: y = !1,
  saving: U,
  onSaveSettings: M,
  onSaveKey: j,
  onTestProfile: b,
  onProbeComfy: N,
  onFreeComfy: v,
  onImportWorkflow: S,
  onDeleteWorkflow: H,
  onPickWorkflowFile: A
}) {
  const [x, g] = f.useState(c), [w, Q] = f.useState(c.activeProfileId || c.profiles[0]?.id || ""), [G, O] = f.useState(""), [P, ae] = f.useState("comfy-qwen"), [_, ee] = f.useState(!1), [ge, xe] = f.useState(null), [ze, ne] = f.useState(!1), le = x.profiles.find((R) => R.id === w) ?? x.profiles[0], J = (R, ce) => {
    g((W) => ({
      ...W,
      profiles: W.profiles.map((je) => je.id === R ? { ...je, ...ce } : je)
    })), ne(!0);
  }, Y = () => {
    const ce = [...ed, ...py].find((Ce) => Ce.key === P) ?? ed[0], W = `${ce.key}-${Date.now().toString(36).slice(-4)}`, je = { id: W, ...ce.profile };
    g((Ce) => ({
      ...Ce,
      profiles: [...Ce.profiles, je]
    })), Q(W), O(""), xe(null), ne(!0), je.backend === "comfyui" && N(je.comfyUrl || "http://127.0.0.1:8188");
  }, h = (R) => {
    if (x.profiles.length <= 1) return;
    const ce = x.profiles.filter((je) => je.id !== R), W = x.activeProfileId === R ? ce[0].id : x.activeProfileId;
    g((je) => ({
      ...je,
      activeProfileId: W,
      profiles: ce
    })), Q(ce[0].id), ne(!0);
  }, $ = async () => {
    await M(x), ne(!1);
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("div", { className: "cw-banner", style: { position: "sticky", top: 0, zIndex: 20, backdropFilter: "blur(10px)" }, children: [
      /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12.5 }, children: ze ? "档案设置已修改，点击右侧保存生效。" : "多档案隔离管理，每个档案的 API Key 独立保存在本地密钥文件，不进入 config.json。" }),
      /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-primary is-sm", disabled: U || !ze, onClick: () => void $(), children: [
        /* @__PURE__ */ l.jsx(wa, { size: 13 }),
        " ",
        U ? "保存中…" : "保存档案设置"
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 12 }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: x.profiles.map((R) => {
          const ce = le?.id === R.id, W = x.activeProfileId === R.id;
          return /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: `cw-chip${ce ? " is-active" : ""}`,
              style: { display: "inline-flex", alignItems: "center", gap: 5 },
              onClick: () => {
                Q(R.id), O(""), xe(null);
              },
              children: [
                /* @__PURE__ */ l.jsx("span", { children: R.name }),
                W && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-ok", style: { padding: "0 5px", fontSize: 10 }, children: "当前" })
              ]
            },
            R.id
          );
        }) }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-input",
              style: { width: 250 },
              value: P,
              onChange: (R) => ae(R.target.value),
              children: [
                /* @__PURE__ */ l.jsx("optgroup", { label: "本地 ComfyUI（免费离线 · 五大主力 + 自定义）", children: py.map((R) => /* @__PURE__ */ l.jsx("option", { value: R.key, children: R.label }, R.key)) }),
                /* @__PURE__ */ l.jsx("optgroup", { label: "云端多协议 API", children: ed.map((R) => /* @__PURE__ */ l.jsx("option", { value: R.key, children: R.label }, R.key)) })
              ]
            }
          ),
          /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: Y, children: [
            /* @__PURE__ */ l.jsx(qt, { size: 13 }),
            " 新建档案"
          ] })
        ] })
      ] }),
      le && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 11, paddingTop: 10, borderTop: "1px dashed var(--cw-border)" }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8 }, children: [
            /* @__PURE__ */ l.jsx("b", { children: le.name }),
            /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: le.backend === "comfyui" ? "本地 ComfyUI" : "云端" }),
            /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: le.id }),
            x.activeProfileId === le.id ? /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-ok", children: "当前生效档案" }) : /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-ghost is-sm",
                onClick: () => {
                  g((R) => ({ ...R, activeProfileId: le.id })), ne(!0);
                },
                children: [
                  /* @__PURE__ */ l.jsx(fd, { size: 12 }),
                  " 设为当前生效"
                ]
              }
            )
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm",
                disabled: _ || ze,
                title: ze ? "请先保存修改后再测试连接" : "发一张极简测试图验证接口与 Key 是否通畅",
                onClick: async () => {
                  ee(!0), xe(null);
                  try {
                    const R = await b(le.id);
                    xe(R);
                  } finally {
                    ee(!1);
                  }
                },
                children: [
                  /* @__PURE__ */ l.jsx(hd, { size: 12 }),
                  " ",
                  _ ? "测试中…" : le.backend === "comfyui" ? "测试本地连接" : "测试云端连接"
                ]
              }
            ),
            x.profiles.length > 1 && /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-danger is-sm", onClick: () => h(le.id), children: [
              /* @__PURE__ */ l.jsx(Gt, { size: 12 }),
              " 删除档案"
            ] })
          ] })
        ] }),
        ge && /* @__PURE__ */ l.jsx(
          "div",
          {
            style: {
              fontSize: 12,
              padding: "8px 10px",
              borderRadius: "var(--cw-radius-sm)",
              border: `1px solid ${ge.ok ? "var(--cw-sage)" : "var(--cw-rose)"}`,
              color: ge.ok ? "var(--cw-sage)" : "var(--cw-rose)"
            },
            children: ge.detail
          }
        ),
        le.backend === "comfyui" ? /* @__PURE__ */ l.jsx(
          vj,
          {
            profile: le,
            probe: p,
            probing: y,
            workflows: u,
            onPatch: (R) => J(le.id, R),
            onProbe: N,
            onFreeVram: v,
            onImportWorkflow: S,
            onDeleteWorkflow: H,
            onPickWorkflowFile: A
          }
        ) : /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }, children: [
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "档案显示名" }),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  value: le.name,
                  onChange: (R) => J(le.id, { name: R.target.value })
                }
              )
            ] }),
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "接口地址（支持短名 ark/openai/gemini/bailian 或完整 URL）" }),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: "https://ark.cn-beijing.volces.com/api/v3",
                  value: le.endpoint,
                  onChange: (R) => J(le.id, { endpoint: R.target.value })
                }
              )
            ] }),
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "模型名（Model）" }),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: "如 doubao-seedream-4-0-250828 / gpt-image-1",
                  value: le.model,
                  onChange: (R) => J(le.id, { model: R.target.value })
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 10 }, children: [
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "请求体协议风格" }),
              /* @__PURE__ */ l.jsx(
                "select",
                {
                  className: "cw-input",
                  value: le.requestStyle,
                  onChange: (R) => J(le.id, { requestStyle: R.target.value }),
                  children: xj.map((R) => /* @__PURE__ */ l.jsx("option", { value: R.value, children: R.label }, R.value))
                }
              )
            ] }),
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "参考图发送方式" }),
              /* @__PURE__ */ l.jsx(
                "select",
                {
                  className: "cw-input",
                  value: le.refMode,
                  onChange: (R) => J(le.id, { refMode: R.target.value }),
                  children: wj.map((R) => /* @__PURE__ */ l.jsx("option", { value: R.value, children: R.label }, R.value))
                }
              )
            ] }),
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "默认出图尺寸" }),
              /* @__PURE__ */ l.jsx(
                wd,
                {
                  value: le.size,
                  onChange: (R) => J(le.id, { size: R })
                }
              )
            ] }),
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "最多参考图张数" }),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "number",
                  className: "cw-input",
                  min: 0,
                  max: 12,
                  value: le.maxRefs,
                  onChange: (R) => J(le.id, { maxRefs: Math.max(0, Math.min(12, Number(R.target.value) || 0)) })
                }
              )
            ] }),
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "超时（秒）" }),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "number",
                  className: "cw-input",
                  min: 15,
                  max: 300,
                  value: le.timeoutSec,
                  onChange: (R) => J(le.id, { timeoutSec: Math.max(15, Math.min(300, Number(R.target.value) || 120)) })
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs(
            "div",
            {
              className: "cw-stack-sm",
              style: {
                padding: "10px 12px",
                borderRadius: "var(--cw-radius-sm)",
                background: "var(--cw-surface-muted)",
                border: "1px solid var(--cw-border)",
                gap: 8
              },
              children: [
                /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
                  /* @__PURE__ */ l.jsx($y, { size: 14 }),
                  /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "此档案 API Key：" }),
                  /* @__PURE__ */ l.jsx("span", { className: `cw-pill ${d?.[le.id]?.source && d[le.id].source !== "none" ? "tone-ok" : ""}`, children: d?.[le.id]?.label || (r[le.id] ? `已存本地密钥（${r[le.id]}）` : `未保存（回退读取环境变量 ${le.apiKeyEnv || "STUDIO_IMGGEN_API_KEY / IMGGEN_API_KEY"}）`) })
                ] }),
                /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "password",
                      className: "cw-input",
                      style: { flex: 1, minWidth: 210 },
                      placeholder: "直接输入本地 API Key（优先于环境变量；留空点保存可清空本地 Key）",
                      value: G,
                      onChange: (R) => O(R.target.value)
                    }
                  ),
                  /* @__PURE__ */ l.jsx(
                    "button",
                    {
                      type: "button",
                      className: "cw-btn is-sm",
                      onClick: async () => {
                        await j(le.id, G), O("");
                      },
                      children: "单独保存 Key"
                    }
                  )
                ] }),
                /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
                  /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-2)" }, children: "回退环境变量名（可自定义）：" }),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "text",
                      className: "cw-input",
                      style: { width: 230 },
                      placeholder: "如 ARK_API_KEY / OPENAI_API_KEY",
                      value: le.apiKeyEnv ?? "",
                      onChange: (R) => J(le.id, {
                        apiKeyEnv: R.target.value.replace(/[^A-Za-z0-9_]/g, "").slice(0, 64)
                      })
                    }
                  ),
                  /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: "留空则依次兜底读 STUDIO_IMGGEN_API_KEY → IMGGEN_API_KEY（修改后需点上方「保存档案设置」）" })
                ] })
              ]
            }
          ),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }, children: [
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: le.requestStyle === "template" ? "自定义 JSON 请求模板（支持 {{prompt}} {{size}} {{n}} {{model}} {{refs_json}}）" : "额外 JSON 请求参数（可选，会合并进请求体）" }),
              /* @__PURE__ */ l.jsx(
                "textarea",
                {
                  className: "cw-input",
                  rows: 3,
                  placeholder: '如 {"quality":"high"}',
                  value: le.extraBody,
                  onChange: (R) => J(le.id, { extraBody: R.target.value })
                }
              )
            ] }),
            /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "额外自定义请求头 JSON（可选）" }),
              /* @__PURE__ */ l.jsx(
                "textarea",
                {
                  className: "cw-input",
                  rows: 3,
                  placeholder: '如 {"X-Custom-Source":"chaomuwen"}',
                  value: le.extraHeaders,
                  onChange: (R) => J(le.id, { extraHeaders: R.target.value })
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "checkbox",
                checked: le.watermark,
                onChange: (R) => J(le.id, { watermark: R.target.checked })
              }
            ),
            /* @__PURE__ */ l.jsx("span", { children: "保留服务商自带水印（默认关闭 watermark: false，避免火山 Seedream 自动加水印）" })
          ] })
        ] })
      ] })
    ] })
  ] });
}
function bj({
  petName: c = "猫猫",
  defaultGalleryDir: r = "",
  settings: d,
  onebotTokenMask: u,
  saving: p,
  onPickDirectory: y,
  onSaveSettings: U,
  onSaveOnebotToken: M,
  onTestQq: j
}) {
  const [b, N] = f.useState(d), [v, S] = f.useState(""), [H, A] = f.useState(!1), [x, g] = f.useState(null), [w, Q] = f.useState(!1), G = async () => {
    await U(b), Q(!1);
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("div", { className: "cw-banner", style: { position: "sticky", top: 0, zIndex: 20, backdropFilter: "blur(10px)" }, children: [
      /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12.5 }, children: w ? "出图行为或 QQ 通道已修改，点击右侧保存生效。" : "统一管理生图存盘目录、是否先返图给角色审看与发送，以及可选的 QQ 发送通道。" }),
      /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-primary is-sm", disabled: p || !w, onClick: () => void G(), children: [
        /* @__PURE__ */ l.jsx(wa, { size: 13 }),
        " ",
        p ? "保存中…" : "保存设置"
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 8 }, children: [
      /* @__PURE__ */ l.jsx("h3", { className: "cw-card-title", style: { marginBottom: 2 }, children: "出图行为与相册存储" }),
      /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "checkbox",
            checked: b.returnBlobToSession,
            onChange: (O) => {
              N((P) => ({ ...P, returnBlobToSession: O.target.checked })), Q(!0);
            }
          }
        ),
        /* @__PURE__ */ l.jsxs("span", { children: [
          "画完把成图返给",
          c,
          "自己审看，并允许她满意后通过 pet_say 发到本地聊天页或重画（推荐开启；会耗少量看图 token）"
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "checkbox",
            checked: b.autoWearFromWardrobe,
            onChange: (O) => {
              N((P) => ({ ...P, autoWearFromWardrobe: O.target.checked })), Q(!0);
            }
          }
        ),
        /* @__PURE__ */ l.jsx("span", { children: "未指定服饰时，优先自动沿用内置衣柜「此刻穿着」的服装与参考图（推荐开启）" })
      ] }),
      /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "checkbox",
            checked: b.redrawDiscipline,
            onChange: (O) => {
              N((P) => ({ ...P, redrawDiscipline: O.target.checked })), Q(!0);
            }
          }
        ),
        /* @__PURE__ */ l.jsx("span", { children: "云端参考图启用「只取长相与款式、构图姿势按文字重画」纪律词（防复读三视图站姿）" })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "checkbox",
              checked: b.compressRefs !== !1,
              onChange: (O) => {
                N((P) => ({ ...P, compressRefs: O.target.checked })), Q(!0);
              }
            }
          ),
          /* @__PURE__ */ l.jsx("span", { children: "云端发图前自动轻压大参考图（仅压缩内存发送副本，本地原图不动；大幅提速并防 Cloudflare 524 超时）" })
        ] }),
        b.compressRefs !== !1 && /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { color: "var(--cw-ink-3)" }, children: "长边上限：" }),
          /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-input",
              style: { width: 145 },
              value: String(b.compressRefMaxEdge || 1280),
              onChange: (O) => {
                N((P) => ({ ...P, compressRefMaxEdge: Number(O.target.value) || 1280 })), Q(!0);
              },
              children: [
                /* @__PURE__ */ l.jsx("option", { value: "1024", children: "1024px（最快）" }),
                /* @__PURE__ */ l.jsx("option", { value: "1280", children: "1280px（推荐）" }),
                /* @__PURE__ */ l.jsx("option", { value: "1536", children: "1536px（高清）" }),
                /* @__PURE__ */ l.jsx("option", { value: "2048", children: "2048px（原尺寸级）" })
              ]
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 5, marginTop: 4, paddingTop: 8, borderTop: "1px dashed var(--cw-border)" }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "相册图片保存文件夹（留空默认存工坊目录，切换后历史旧图仍正常显示）" }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              style: { flex: 1, minWidth: 240 },
              placeholder: r ? `默认：${r}` : "留空则保存在默认工坊相册目录",
              value: b.galleryDir || "",
              onChange: (O) => {
                N((P) => ({ ...P, galleryDir: O.target.value })), Q(!0);
              }
            }
          ),
          y && /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-sm",
              onClick: async () => {
                const O = await y("选择生图相册保存文件夹", b.galleryDir || r || void 0);
                O && (N((P) => ({ ...P, galleryDir: O })), Q(!0));
              },
              children: [
                /* @__PURE__ */ l.jsx(md, { size: 13 }),
                " 选择文件夹"
              ]
            }
          ),
          b.galleryDir && /* @__PURE__ */ l.jsx(
            "button",
            {
              type: "button",
              className: "cw-btn is-ghost is-sm",
              onClick: () => {
                N((O) => ({ ...O, galleryDir: "" })), Q(!0);
              },
              children: "恢复默认"
            }
          )
        ] })
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 8 }, children: [
      /* @__PURE__ */ l.jsx("h3", { className: "cw-card-title", style: { marginBottom: 2 }, children: "本地 ComfyUI 队列与显存策略" }),
      /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "checkbox",
            checked: b.comfyAsyncTool !== !1,
            onChange: (O) => {
              N((P) => ({ ...P, comfyAsyncTool: O.target.checked })), Q(!0);
            }
          }
        ),
        /* @__PURE__ */ l.jsxs("span", { children: [
          c,
          "调用本地 ComfyUI 画图时默认后台排队（秒返不卡聊天，画完通过事件通知她审图；关闭则同步等待画完）"
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "checkbox",
            checked: b.comfyFreeBeforeArchSwitch !== !1,
            onChange: (O) => {
              N((P) => ({ ...P, comfyFreeBeforeArchSwitch: O.target.checked })), Q(!0);
            }
          }
        ),
        /* @__PURE__ */ l.jsx("span", { children: "切换本地架构（如 MOSS ↔ Qwen-Image ↔ Krea2）前，自动温和调用 POST /free 卸载旧模型释放显存（推荐开启，不动你的 ComfyUI 进程）" })
      ] }),
      /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "checkbox",
            checked: b.comfyRestartOnArchSwitch === !0,
            onChange: (O) => {
              N((P) => ({ ...P, comfyRestartOnArchSwitch: O.target.checked })), Q(!0);
            }
          }
        ),
        /* @__PURE__ */ l.jsx("span", { children: "高级：跨架构切换时按下方启动命令自动重启 ComfyUI（彻底清理 12GB/16GB 显存碎片；默认关闭，留空命令不生效）" })
      ] }),
      b.comfyRestartOnArchSwitch && /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "ComfyUI 启动命令（含 python.exe 与 main.py 完整路径）" }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "text",
            className: "cw-input",
            placeholder: '如 "D:\\ComfyUI\\venv\\Scripts\\python.exe" "D:\\ComfyUI\\main.py" --listen 127.0.0.1 --port 8188',
            value: b.comfyLaunchCommand || "",
            onChange: (O) => {
              N((P) => ({ ...P, comfyLaunchCommand: O.target.value })), Q(!0);
            }
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", style: { display: "inline-flex", alignItems: "center", gap: 6, marginBottom: 0 }, children: [
          /* @__PURE__ */ l.jsx(a0, { size: 14 }),
          " 可选 QQ 发送通道"
        ] }),
        b.qq.mode === "onebot" && /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-sm",
            disabled: H || w,
            onClick: async () => {
              A(!0), g(null);
              try {
                g(await j());
              } finally {
                A(!1);
              }
            },
            children: [
              /* @__PURE__ */ l.jsx(hd, { size: 12 }),
              " ",
              H ? "检测中…" : "测试 OneBot 连通性"
            ]
          }
        )
      ] }),
      x && /* @__PURE__ */ l.jsx(
        "div",
        {
          style: {
            fontSize: 12,
            padding: "8px 10px",
            borderRadius: "var(--cw-radius-sm)",
            border: `1px solid ${x.ok ? "var(--cw-sage)" : "var(--cw-rose)"}`,
            color: x.ok ? "var(--cw-sage)" : "var(--cw-rose)"
          },
          children: x.detail
        }
      ),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }, children: [
        /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "QQ 发送模式" }),
          /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-input",
              value: b.qq.mode,
              onChange: (O) => {
                N((P) => ({ ...P, qq: { ...P.qq, mode: O.target.value } })), Q(!0);
              },
              children: [
                /* @__PURE__ */ l.jsx("option", { value: "off", children: "关闭（仅存工坊相册）" }),
                /* @__PURE__ */ l.jsx("option", { value: "onebot", children: "OneBot v11 HTTP 直发（SnowLuma / NapCat）" }),
                /* @__PURE__ */ l.jsx("option", { value: "mirror", children: "镜像复制到 QQ 图库（返回 [图片:文件名]）" })
              ]
            }
          )
        ] }),
        b.qq.mode !== "off" && /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, alignSelf: "end", paddingBottom: 6, cursor: "pointer" }, children: [
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "checkbox",
              checked: b.qq.autoSend,
              onChange: (O) => {
                N((P) => ({ ...P, qq: { ...P.qq, autoSend: O.target.checked } })), Q(!0);
              }
            }
          ),
          /* @__PURE__ */ l.jsx("span", { children: "角色画完图自动发往 QQ（关闭则仅在显式 send=true 时发送）" })
        ] })
      ] }),
      b.qq.mode === "mirror" && /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "QQ 插件图片目录路径" }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "text",
            className: "cw-input",
            placeholder: "如 D:\\Coopanion-Gemini\\data\\home\\companion\\images",
            value: b.qq.qqImageDir,
            onChange: (O) => {
              N((P) => ({ ...P, qq: { ...P.qq, qqImageDir: O.target.value } })), Q(!0);
            }
          }
        )
      ] }),
      b.qq.mode === "onebot" && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 10 }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }, children: [
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "默认发送目标" }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "private:QQ号 或 group:群号",
                value: b.qq.defaultTarget,
                onChange: (O) => {
                  N((P) => ({ ...P, qq: { ...P.qq, defaultTarget: O.target.value } })), Q(!0);
                }
              }
            )
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "OneBot HTTP 地址" }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "http://127.0.0.1:3000",
                value: b.qq.onebotUrl,
                onChange: (O) => {
                  N((P) => ({ ...P, qq: { ...P.qq, onebotUrl: O.target.value } })), Q(!0);
                }
              }
            )
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "SnowLuma 配置目录（可选自动发现端口/Token）" }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "留空则使用上方 HTTP 地址与 Token",
                value: b.qq.snowlumaConfigDir,
                onChange: (O) => {
                  N((P) => ({ ...P, qq: { ...P.qq, snowlumaConfigDir: O.target.value } })), Q(!0);
                }
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs(
          "div",
          {
            style: {
              padding: "9px 11px",
              borderRadius: "var(--cw-radius-sm)",
              background: "var(--cw-surface-muted)",
              border: "1px solid var(--cw-border)",
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap"
            },
            children: [
              /* @__PURE__ */ l.jsx($y, { size: 13 }),
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "OneBot Token：" }),
              /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: u || "未保存" }),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "password",
                  className: "cw-input",
                  style: { flex: 1, minWidth: 180 },
                  placeholder: "输入 OneBot accessToken",
                  value: v,
                  onChange: (O) => S(O.target.value)
                }
              ),
              /* @__PURE__ */ l.jsx(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-sm",
                  onClick: async () => {
                    await M(v), S("");
                  },
                  children: "保存 Token"
                }
              )
            ]
          }
        )
      ] })
    ] })
  ] });
}
const wy = [
  { id: "situations", label: "情境" },
  { id: "expressions", label: "神态" },
  { id: "poses", label: "动作" },
  { id: "shots", label: "镜头" },
  { id: "lights", label: "光线" }
];
function jy(c) {
  return Object.entries(c).map(([r, d]) => ({
    file: r,
    trigger: d.trigger ?? "",
    strength: d.strength !== void 0 ? String(d.strength) : "",
    note: d.note ?? ""
  }));
}
function Nj({
  presets: c,
  loraCatalog: r,
  comfyProbe: d,
  comfyProbing: u,
  saving: p,
  onSavePresets: y,
  onResetPresets: U,
  onSaveLoraCatalog: M,
  onProbeComfy: j
}) {
  const [b, N] = f.useState(c), [v, S] = f.useState("situations"), [H, A] = f.useState(!1), [x, g] = f.useState(() => jy(r)), [w, Q] = f.useState(!1);
  f.useEffect(() => {
    g(jy(r)), Q(!1);
  }, [r]);
  const G = Object.entries(d?.loraMeta ?? {}).filter(
    ([, ne]) => ne.source === "auto" && !!ne.trigger
  ), O = (ne, le) => {
    g((J) => J.map((Y, h) => h === ne ? { ...Y, ...le } : Y)), Q(!0);
  }, P = (ne = "") => {
    const le = ne ? d?.loraMeta?.[ne] : void 0;
    g((J) => [
      ...J,
      {
        file: ne,
        trigger: le?.trigger ?? "",
        strength: le?.strength !== void 0 ? String(le.strength) : "0.75",
        note: le?.note ?? ""
      }
    ]), Q(!0);
  }, ae = (ne) => {
    g((le) => le.filter((J, Y) => Y !== ne)), Q(!0);
  }, _ = async () => {
    const ne = {};
    for (const le of x) {
      const J = le.file.trim();
      if (!J) continue;
      const Y = le.trigger.trim(), h = le.note.trim(), $ = le.strength.trim() ? Number(le.strength.trim()) : void 0, R = $ !== void 0 && Number.isFinite($) ? $ : void 0;
      !Y && !h && R === void 0 || (ne[J] = {
        ...Y ? { trigger: Y } : {},
        ...R !== void 0 ? { strength: R } : {},
        ...h ? { note: h } : {}
      });
    }
    await M(ne), Q(!1);
  }, ee = b[v] ?? [], ge = (ne, le) => {
    N((J) => ({
      ...J,
      [v]: J[v].map((Y, h) => h === ne ? { ...Y, ...le } : Y)
    })), A(!0);
  }, xe = () => {
    const ne = `kw-${Date.now().toString(36).slice(-4)}`, le = v === "situations" ? { id: ne, name: "新情境", scene: "", outfit: "", light: "", desc: "" } : { id: ne, name: "新关键词", text: "" };
    N((J) => ({ ...J, [v]: [...J[v], le] })), A(!0);
  }, ze = (ne) => {
    N((le) => ({ ...le, [v]: le[v].filter((J, Y) => Y !== ne) })), A(!0);
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("div", { className: "cw-banner", style: { position: "sticky", top: 0, zIndex: 20, backdropFilter: "blur(10px)" }, children: [
      /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12.5 }, children: "填词词表用于把简短关键词（如「自拍」「黄昏逆光」）自动展开成细腻画面描写，避免参考图僵硬复读。" }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-ghost is-sm",
            disabled: p,
            onClick: async () => {
              await U(), A(!1);
            },
            children: [
              /* @__PURE__ */ l.jsx(pd, { size: 12 }),
              " 恢复默认"
            ]
          }
        ),
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-primary is-sm",
            disabled: p || !H,
            onClick: async () => {
              await y(b), A(!1);
            },
            children: [
              /* @__PURE__ */ l.jsx(wa, { size: 12 }),
              " 保存词表"
            ]
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: wy.map((ne) => /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: `cw-chip${v === ne.id ? " is-active" : ""}`,
            onClick: () => S(ne.id),
            children: [
              ne.label,
              "（",
              b[ne.id].length,
              "）"
            ]
          },
          ne.id
        )) }),
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: xe, children: [
          /* @__PURE__ */ l.jsx(qt, { size: 13 }),
          " 新增",
          wy.find((ne) => ne.id === v)?.label,
          "词"
        ] })
      ] }),
      /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 8 }, children: ee.map((ne, le) => /* @__PURE__ */ l.jsxs(
        "div",
        {
          style: {
            padding: "10px 12px",
            borderRadius: "var(--cw-radius-sm)",
            background: "var(--cw-surface-muted)",
            border: "1px solid var(--cw-border)",
            display: "grid",
            gap: 7
          },
          children: [
            /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "minmax(120px, 160px) minmax(120px, 180px) 1fr auto", gap: 6, alignItems: "center" }, children: [
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: "关键词名称",
                  value: ne.name,
                  onChange: (J) => ge(le, { name: J.target.value })
                }
              ),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: "别名（逗号分隔）",
                  value: (ne.aliases ?? []).join(", "),
                  onChange: (J) => ge(le, {
                    aliases: J.target.value.split(/[,，、\s]+/).map((Y) => Y.trim()).filter(Boolean)
                  })
                }
              ),
              v === "situations" ? /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: "整体氛围描写",
                  value: ne.desc ?? "",
                  onChange: (J) => ge(le, { desc: J.target.value })
                }
              ) : /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: "展开后的具体画面描写",
                  value: ne.text ?? "",
                  onChange: (J) => ge(le, { text: J.target.value })
                }
              ),
              /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-danger is-sm", onClick: () => ze(le), children: /* @__PURE__ */ l.jsx(Gt, { size: 12 }) })
            ] }),
            v === "situations" && /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }, children: [
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: "默认场景（可选）",
                  value: ne.scene ?? "",
                  onChange: (J) => ge(le, { scene: J.target.value })
                }
              ),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: "默认服饰（可选）",
                  value: ne.outfit ?? "",
                  onChange: (J) => ge(le, { outfit: J.target.value })
                }
              ),
              /* @__PURE__ */ l.jsx(
                "input",
                {
                  type: "text",
                  className: "cw-input",
                  placeholder: "默认光线名（如 午后暖阳）",
                  value: ne.light ?? "",
                  onChange: (J) => ge(le, { light: J.target.value })
                }
              )
            ] })
          ]
        },
        `${v}-${le}`
      )) })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { children: [
          /* @__PURE__ */ l.jsx("div", { style: { fontWeight: 600, fontSize: 13.5 }, children: "本地画风 / 辅助 LoRA 激活词词典" }),
          /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)", marginTop: 2 }, children: [
            "本机带 ",
            /* @__PURE__ */ l.jsx("code", { children: "trigger_word" }),
            " 文件头或 ",
            /* @__PURE__ */ l.jsx("code", { children: ".info" }),
            " 的 LoRA 会自动识别；外部下载的画风 LoRA 可在此补充激活词、默认权重和备注，试画工坊与陪伴者调用 ",
            /* @__PURE__ */ l.jsx("code", { children: "loras" }),
            " 时都会自动带入。"
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-ghost is-sm",
              disabled: u,
              onClick: () => void j(),
              children: [
                /* @__PURE__ */ l.jsx(Oa, { size: 12 }),
                " ",
                u ? "扫描中…" : "刷新本机 LoRA"
              ]
            }
          ),
          d?.loras && d.loras.length > 0 && /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-input",
              style: { width: 150, height: 28, fontSize: 12, padding: "2px 6px" },
              value: "",
              onChange: (ne) => {
                const le = ne.target.value;
                le && (x.some((J) => J.file.trim() === le) || P(le));
              },
              children: [
                /* @__PURE__ */ l.jsx("option", { value: "", children: "+ 从本机选择添加" }),
                d.loras.map((ne) => /* @__PURE__ */ l.jsx("option", { value: ne, children: ne }, ne))
              ]
            }
          ),
          /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: () => P(""), children: [
            /* @__PURE__ */ l.jsx(qt, { size: 12 }),
            " 手动新增"
          ] }),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-primary is-sm",
              disabled: p || !w,
              onClick: () => void _(),
              children: [
                /* @__PURE__ */ l.jsx(wa, { size: 12 }),
                " 保存词典"
              ]
            }
          )
        ] })
      ] }),
      G.length > 0 && /* @__PURE__ */ l.jsxs(
        "div",
        {
          style: {
            padding: "8px 10px",
            borderRadius: "var(--cw-radius-sm)",
            background: "var(--cw-surface-muted)",
            border: "1px dashed var(--cw-border)",
            fontSize: 12,
            color: "var(--cw-ink-2)"
          },
          children: [
            /* @__PURE__ */ l.jsxs("div", { style: { fontWeight: 600, marginBottom: 4 }, children: [
              "已从本机模型文件头自动识别 ",
              G.length,
              " 个 LoRA（无需手动登记，如需覆盖权重或加备注可点上方添加）："
            ] }),
            /* @__PURE__ */ l.jsx("div", { style: { display: "flex", flexWrap: "wrap", gap: 6 }, children: G.map(([ne, le]) => /* @__PURE__ */ l.jsxs("span", { className: "cw-pill", children: [
              ne,
              " → ",
              le.trigger
            ] }, ne)) })
          ]
        }
      ),
      x.length === 0 ? /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)", padding: "6px 2px" }, children: [
        "暂无手动登记的 LoRA 词典条目。如果某些外部画风 LoRA（如 ",
        /* @__PURE__ */ l.jsx("code", { children: "NijiSemiReal-v1.safetensors" }),
        "）文件头未写激活词，可点上方「从本机选择添加」补充。"
      ] }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 8 }, children: x.map((ne, le) => /* @__PURE__ */ l.jsxs(
        "div",
        {
          style: {
            padding: "8px 10px",
            borderRadius: "var(--cw-radius-sm)",
            background: "var(--cw-surface-muted)",
            border: "1px solid var(--cw-border)",
            display: "grid",
            gridTemplateColumns: "minmax(160px, 1.2fr) minmax(140px, 1.1fr) 76px minmax(110px, 0.9fr) auto",
            gap: 6,
            alignItems: "center"
          },
          children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "LoRA 文件名（如 NijiSemiReal-v1.safetensors）",
                value: ne.file,
                onChange: (J) => O(le, { file: J.target.value })
              }
            ),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "激活词（可留空表示无需触发词）",
                value: ne.trigger,
                onChange: (J) => O(le, { trigger: J.target.value })
              }
            ),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "number",
                step: 0.05,
                min: -2,
                max: 3,
                className: "cw-input",
                placeholder: "权重",
                title: "推荐默认权重（留空默认 0.75）",
                value: ne.strength,
                onChange: (J) => O(le, { strength: J.target.value })
              }
            ),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                placeholder: "风格备注（给陪伴者看）",
                value: ne.note,
                onChange: (J) => O(le, { note: J.target.value })
              }
            ),
            /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-danger is-sm", onClick: () => ae(le), children: /* @__PURE__ */ l.jsx(Gt, { size: 12 }) })
          ]
        },
        `lora-row-${le}`
      )) })
    ] })
  ] });
}
function by(c, r) {
  if (c * r <= 11e5) return { size: `${c}x${r}`, scaled: !1 };
  const d = Math.sqrt(1024 * 1024 / (c * r)), u = (p) => Math.max(256, Math.min(2048, Math.round(p * d / 32) * 32));
  return { size: `${u(c)}x${u(r)}`, scaled: !0 };
}
function Sj(c) {
  try {
    const r = new Date(c), d = (u) => String(u).padStart(2, "0");
    return `${r.getFullYear()}-${d(r.getMonth() + 1)}-${d(r.getDate())} ${d(r.getHours())}:${d(r.getMinutes())}`;
  } catch {
    return "";
  }
}
function Cj({ ctx: c, petDisplayName: r }) {
  const [d, u] = f.useState(null), [p, y] = f.useState(!0), [U, M] = f.useState(!1), [j, b] = f.useState(""), [N, v] = f.useState(""), [S, H] = f.useState("draw"), [A, x] = f.useState(""), [g, w] = f.useState(""), [Q, G] = f.useState([]), [O, P] = f.useState([]), [ae, _] = f.useState(""), [ee, ge] = f.useState([]), [xe, ze] = f.useState(""), [ne, le] = f.useState(""), [J, Y] = f.useState(""), [h, $] = f.useState(""), [R, ce] = f.useState(""), [W, je] = f.useState(""), [Ce, Se] = f.useState(1), [z, ie] = f.useState(!1), [q, Z] = f.useState(""), [ke, Be] = f.useState(""), [Oe, oe] = f.useState(""), [we, Qe] = f.useState(""), [Ze, tt] = f.useState(""), [it, me] = f.useState(""), [Le, at] = f.useState(""), [Pe, kt] = f.useState(0.55), _t = f.useRef(null), [rt, I] = f.useState(null), [ue, fe] = f.useState(!1), [Ne, _e] = f.useState({ running: null, queued: [], recent: [] }), [$e, We] = f.useState(!1), [Me, bt] = f.useState(null), [L, De] = f.useState(!1), [xt, Dt] = f.useState(null), [Qt, sa] = f.useState({}), lt = f.useRef(/* @__PURE__ */ new Set()), [Rt, ia] = f.useState(null), [Et, ca] = f.useState(""), zt = (C) => {
    v(C), window.setTimeout(() => {
      v((ve) => ve === C ? "" : ve);
    }, 3600);
  }, E = f.useCallback(async () => {
    y(!0), b("");
    try {
      const C = await c.invoke("studio_imggen_overview");
      if (c.signal.aborted) return;
      u(C), C.comfyQueue && _e(C.comfyQueue), x((ve) => ve || C.settings.activeProfileId || C.settings.profiles[0]?.id || ""), G((ve) => ve.length === 0 && C.libraryOptions.characters.length === 1 ? [C.libraryOptions.characters[0].name] : ve);
    } catch (C) {
      c.signal.aborted || b(qe(C));
    } finally {
      c.signal.aborted || y(!1);
    }
  }, [c]);
  f.useEffect(() => {
    E();
  }, [E]);
  const pe = f.useCallback(
    async (C) => {
      if (!(!C || Qt[C] || lt.current.has(C))) {
        lt.current.add(C);
        try {
          const ve = await c.invoke("studio_gallery_image", [C]);
          if (c.signal.aborted) return;
          ve?.ok && ve.dataUrl && sa((Re) => ({ ...Re, [C]: ve.dataUrl }));
        } catch {
        } finally {
          lt.current.delete(C);
        }
      }
    },
    [c, Qt]
  );
  f.useEffect(() => {
    if (!(S !== "gallery" || !d))
      for (const C of d.gallery.slice(0, 24))
        pe(C.id);
  }, [S, d, pe]);
  const be = f.useMemo(() => d ? d.settings.profiles.find((C) => C.id === (A || d.settings.activeProfileId)) ?? d.settings.profiles[0] ?? null : null, [d, A]), T = be?.backend === "comfyui", re = f.useCallback(
    async (C) => {
      fe(!0);
      try {
        const ve = await c.invoke("studio_comfy_probe", C ? [C] : []);
        return c.signal.aborted || I(ve), ve;
      } catch (ve) {
        const Re = {
          online: !1,
          url: C || "http://127.0.0.1:8188",
          checkpoints: [],
          unets: [],
          ggufUnets: [],
          clips: [],
          clipTypes: [],
          vaes: [],
          loras: [],
          samplers: [],
          schedulers: [],
          error: qe(ve)
        };
        return c.signal.aborted || I(Re), Re;
      } finally {
        c.signal.aborted || fe(!1);
      }
    },
    [c]
  );
  f.useEffect(() => {
    if (!d || rt || ue) return;
    const C = d.settings.profiles.find((ve) => ve.backend === "comfyui");
    C && (S === "profiles" || S === "presets" || T) && re(C.comfyUrl);
  }, [d, S, T, rt, ue, re]), f.useEffect(() => {
    if (!!!(Ne.running || Ne.queued.length > 0 || L && T)) return;
    const ve = window.setInterval(async () => {
      try {
        const Re = await c.invoke("studio_comfy_queue");
        if (c.signal.aborted) return;
        _e(Re);
      } catch {
      }
    }, 2e3);
    return () => window.clearInterval(ve);
  }, [c, Ne.running, Ne.queued.length, L, T]);
  const D = async (C) => {
    try {
      const ve = await c.invoke("studio_comfy_cancel", [
        C || "",
        be?.comfyUrl || ""
      ]);
      ve.queue && _e(ve.queue), zt(ve.note || "已处理取消请求");
    } catch (ve) {
      b(qe(ve));
    }
  }, de = async (C) => {
    try {
      const ve = await c.invoke("studio_comfy_free", [
        C || be?.comfyUrl || ""
      ]);
      return zt(ve.note), ve;
    } catch (ve) {
      const Re = qe(ve);
      return b(Re), { ok: !1, note: Re };
    }
  }, Ee = async (C) => {
    const ve = await c.invoke("studio_comfy_import_workflow", [C]);
    return u((Re) => Re && { ...Re, comfyWorkflows: ve.workflows }), { workflow: ve.workflow, convertedFromUi: ve.convertedFromUi };
  }, Ie = async (C) => {
    const ve = await c.invoke("studio_comfy_delete_workflow", [C]);
    u((Re) => Re && { ...Re, comfyWorkflows: ve.workflows }), zt("已删除自定义工作流");
  }, Ye = async (C) => {
    M(!0), b("");
    try {
      const ve = await c.invoke("studio_comfy_save_lora_catalog", [C]);
      u((wt) => wt && { ...wt, loraCatalog: ve.loraCatalog });
      const Re = d?.settings.profiles.find((wt) => wt.backend === "comfyui");
      Re && re(Re.comfyUrl), zt("画风 LoRA 激活词词典已保存");
    } catch (ve) {
      b(qe(ve));
    } finally {
      M(!1);
    }
  }, Ve = (C) => {
    tt(C.filename), me(Qt[C.id] || ""), at("");
    let ve = "";
    if (C.width && C.height) {
      const Re = by(C.width, C.height);
      je(Re.size), ve = Re.scaled ? `（原图 ${C.width}×${C.height} 已按比例适配为 ${Re.size} 防爆显存，可手动改回）` : `（已同步原图尺寸 ${C.width}×${C.height}）`;
    }
    if (g.trim() || w(C.prompt), d && be?.backend !== "comfyui") {
      const Re = d.settings.profiles.find((wt) => wt.backend === "comfyui");
      Re ? (x(Re.id), zt(`已载入底图 ${C.filename}${ve}，并自动切换到本地档案「${Re.name}」`)) : zt(`已载入底图 ${C.filename}${ve}；请先在「模型档案」新建一个本地 ComfyUI 档案用于重绘`);
    } else
      zt(`已载入重绘底图 ${C.filename}${ve}，调整重绘幅度和描述即可生成`);
    H("draw");
  }, Nt = (C, ve, Re) => {
    Re(C.includes(ve) ? C.filter((wt) => wt !== ve) : [...C, ve]);
  }, Lt = () => {
    const C = Oe.trim() ? Number(Oe.trim()) : void 0;
    return {
      prompt: g.trim(),
      profileId: A || d?.settings.activeProfileId,
      characters: Q,
      outfits: O,
      scene: ae,
      props: ee,
      situation: xe,
      expression: ne,
      pose: J,
      shot: h,
      light: R,
      size: W.trim() || void 0,
      count: Ce,
      ...T && ke.trim() ? { negative: ke.trim() } : {},
      ...T && C !== void 0 && Number.isFinite(C) ? { seed: Math.floor(C) } : {},
      ...T && we.trim() ? { extraLoras: we.trim() } : {},
      ...T && Ze ? { sourceFile: Ze, denoise: Pe } : {},
      ...T && Le ? { initImageDataUrl: Le, denoise: Pe } : {},
      sendQq: z,
      caption: q.trim() || void 0
    };
  }, ht = async () => {
    if (!g.trim()) {
      b("请先填写画面描述再预览拼词");
      return;
    }
    We(!0), b("");
    try {
      const C = await c.invoke("studio_imggen_preview_prompt", [Lt()]);
      bt(C);
    } catch (C) {
      b(qe(C));
    } finally {
      We(!1);
    }
  }, It = async () => {
    if (!g.trim()) {
      b("请先填写想画的画面描述");
      return;
    }
    De(!0), b("");
    try {
      const C = await c.invoke("studio_imggen_draw", [Lt()]);
      if (C.comfyQueue && _e(C.comfyQueue), !C.ok) {
        b(C.message);
        return;
      }
      sa((ve) => ({ ...ve, ...C.previews ?? {} })), u((ve) => ve && { ...ve, gallery: C.gallery }), Dt({
        message: C.message,
        records: C.records,
        composedPrompt: C.composedPrompt
      }), zt(`生图完成！已存入工坊相册（${C.records.length} 张）`);
    } catch (C) {
      b(qe(C));
    } finally {
      De(!1);
    }
  }, kl = async (C) => {
    ca(C), b("");
    try {
      const ve = await c.invoke(
        "studio_gallery_resend_qq",
        [C]
      );
      u((Re) => Re && { ...Re, gallery: ve.gallery }), ve.ok ? zt(ve.note || "已发往 QQ") : b(ve.note || "发送 QQ 失败");
    } catch (ve) {
      b(qe(ve));
    } finally {
      ca("");
    }
  }, Oi = async (C) => {
    if (c.ui?.confirm ? await c.ui.confirm({
      title: "删除这张相册照片？",
      body: `将删除本地文件 ${C.filename} 及其记录，不可撤销。`,
      danger: !0
    }) : window.confirm(`确认删除 ${C.filename} 吗？`))
      try {
        const Re = await c.invoke("studio_gallery_delete", [C.id]);
        u((wt) => wt && { ...wt, gallery: Re.gallery }), Rt?.record?.id === C.id && ia(null), zt("已删除相册图片");
      } catch (Re) {
        b(qe(Re));
      }
  }, Di = async (C) => {
    M(!0), b("");
    try {
      const ve = await c.invoke("studio_imggen_save_settings", [C]);
      u((Re) => Re && { ...Re, settings: ve.settings, ...ve.profileKeyStatuses ? { profileKeyStatuses: ve.profileKeyStatuses } : {} }), x(ve.settings.activeProfileId), zt("已保存生图档案与通道设置");
    } catch (ve) {
      b(qe(ve));
    } finally {
      M(!1);
    }
  }, Ri = async (C, ve) => {
    b("");
    try {
      const Re = await c.invoke("studio_imggen_save_key", [C, ve]);
      u((wt) => wt && { ...wt, profileKeyMasks: Re.profileKeyMasks, ...Re.profileKeyStatuses ? { profileKeyStatuses: Re.profileKeyStatuses } : {} }), zt(ve.trim() ? "API Key 已安全保存至本地密钥文件" : "已清空该档案的 API Key");
    } catch (Re) {
      b(qe(Re));
    }
  }, zn = async (C) => {
    b("");
    try {
      const ve = await c.invoke("studio_imggen_save_onebot_token", [C]);
      u((Re) => Re && { ...Re, onebotTokenMask: ve.onebotTokenMask }), zt("OneBot Token 已安全保存");
    } catch (ve) {
      b(qe(ve));
    }
  }, ts = async (C) => {
    M(!0), b("");
    try {
      const ve = await c.invoke("studio_imggen_save_presets", [C]);
      u((Re) => Re && { ...Re, presets: ve.presets }), zt("已保存填词词表");
    } catch (ve) {
      b(qe(ve));
    } finally {
      M(!1);
    }
  }, go = async () => {
    M(!0), b("");
    try {
      const C = await c.invoke("studio_imggen_save_presets", ["reset"]);
      u((ve) => ve && { ...ve, presets: C.presets }), zt("已恢复默认关键词词表");
    } catch (C) {
      b(qe(C));
    } finally {
      M(!1);
    }
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-accent", children: [
            /* @__PURE__ */ l.jsx(Uy, { size: 12 }),
            " 内置生图工坊"
          ] }),
          be && /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
            be.name,
            " · ",
            be.backend === "comfyui" ? `本地 ComfyUI (${be.comfyArch || "custom"})` : be.model || "未填模型"
          ] }),
          d?.currentOutfit && /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
            "此刻衣柜穿着：",
            d.currentOutfit
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: () => void E(), disabled: p, children: [
          /* @__PURE__ */ l.jsx(Oa, { size: 13 }),
          " 刷新"
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-chips", children: [
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: `cw-chip${S === "draw" ? " is-active" : ""}`, onClick: () => H("draw"), children: [
          /* @__PURE__ */ l.jsx(ro, { size: 13 }),
          " 试画工坊"
        ] }),
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: `cw-chip${S === "gallery" ? " is-active" : ""}`, onClick: () => H("gallery"), children: [
          /* @__PURE__ */ l.jsx(ki, { size: 13 }),
          " 历史相册（",
          d?.gallery.length ?? 0,
          "）"
        ] }),
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: `cw-chip${S === "profiles" ? " is-active" : ""}`, onClick: () => H("profiles"), children: [
          /* @__PURE__ */ l.jsx(By, { size: 13 }),
          " 模型档案"
        ] }),
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: `cw-chip${S === "delivery" ? " is-active" : ""}`, onClick: () => H("delivery"), children: [
          /* @__PURE__ */ l.jsx(Ei, { size: 13 }),
          " 出图与 QQ"
        ] }),
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: `cw-chip${S === "presets" ? " is-active" : ""}`, onClick: () => H("presets"), children: [
          /* @__PURE__ */ l.jsx(Vy, { size: 13 }),
          " 填词词表"
        ] })
      ] })
    ] }),
    j && /* @__PURE__ */ l.jsx("div", { className: "cw-card", style: { padding: "10px 14px", borderColor: "var(--cw-rose)", color: "var(--cw-rose)", fontSize: 12.5 }, children: j }),
    N && /* @__PURE__ */ l.jsx("div", { className: "cw-card", style: { padding: "9px 14px", borderColor: "var(--cw-accent)", fontSize: 12.5 }, children: N }),
    S === "draw" && d && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
      (T || Ne.running || Ne.queued.length > 0) && /* @__PURE__ */ l.jsxs(
        "section",
        {
          className: "cw-card",
          style: {
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
            borderColor: Ne.running ? "var(--cw-accent)" : void 0
          },
          children: [
            /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5 }, children: [
              /* @__PURE__ */ l.jsx(Hy, { size: 14 }),
              /* @__PURE__ */ l.jsx("b", { children: "本地 ComfyUI：" }),
              Ne.running ? /* @__PURE__ */ l.jsxs("span", { style: { color: "var(--cw-accent)", fontWeight: 600 }, children: [
                "正在生成 [",
                Ne.running.profileName,
                "] · ",
                Ne.running.progressText || "推理中…"
              ] }) : /* @__PURE__ */ l.jsx("span", { style: { color: rt?.online ? "var(--cw-sage)" : "var(--cw-ink-3)" }, children: rt?.online ? `空闲就绪（${rt.gpuName || "GPU"}${rt.vramTotal ? ` · 可用 ${(Number(rt.vramFree ?? 0) / 1024 ** 3).toFixed(1)}/${(rt.vramTotal / 1024 ** 3).toFixed(1)} GB` : ""}）` : "点击右侧可刷新本地服务状态" }),
              Ne.queued.length > 0 && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-accent", children: [
                "排队 ",
                Ne.queued.length,
                " 个"
              ] })
            ] }),
            /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: [
              /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-ghost is-sm",
                  disabled: ue,
                  onClick: () => void re(be?.comfyUrl),
                  children: [
                    /* @__PURE__ */ l.jsx(Oa, { size: 12 }),
                    " 探测显存"
                  ]
                }
              ),
              /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-ghost is-sm",
                  onClick: () => void de(be?.comfyUrl),
                  children: [
                    /* @__PURE__ */ l.jsx(gd, { size: 12 }),
                    " 释放显存"
                  ]
                }
              ),
              (Ne.running || Ne.queued.length > 0) && /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-danger is-sm",
                  onClick: () => void D(),
                  children: [
                    /* @__PURE__ */ l.jsx(U0, { size: 11 }),
                    " 中断当前"
                  ]
                }
              )
            ] })
          ]
        }
      ),
      /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 12 }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "minmax(200px, 280px) minmax(140px, 180px) 100px", gap: 10, alignItems: "end", flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "本次使用档案" }),
            /* @__PURE__ */ l.jsx("select", { className: "cw-input", value: A, onChange: (C) => x(C.target.value), children: d.settings.profiles.map((C) => /* @__PURE__ */ l.jsxs("option", { value: C.id, children: [
              C.backend === "comfyui" ? "[本地] " : "[云端] ",
              C.name,
              "（",
              C.backend === "comfyui" ? C.comfyArch || "custom" : C.model || "未填模型",
              "）"
            ] }, C.id)) })
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "尺寸（预设或自定义）" }),
            /* @__PURE__ */ l.jsx(
              wd,
              {
                value: W,
                emptyLabel: `跟随档案默认（${be?.size || "1024x1024"}）`,
                placeholder: be?.size || "1024x1024",
                onChange: je
              }
            )
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "张数" }),
            /* @__PURE__ */ l.jsxs("select", { className: "cw-input", value: String(Ce), onChange: (C) => Se(Number(C.target.value) || 1), children: [
              /* @__PURE__ */ l.jsx("option", { value: "1", children: "1 张" }),
              /* @__PURE__ */ l.jsx("option", { value: "2", children: "2 张" }),
              /* @__PURE__ */ l.jsx("option", { value: "3", children: "3 张" }),
              /* @__PURE__ */ l.jsx("option", { value: "4", children: "4 张" })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "画面描述（自然语言写清在做什么、在哪、光影与氛围）*" }),
          /* @__PURE__ */ l.jsx(
            "textarea",
            {
              className: "cw-input",
              rows: 3,
              placeholder: `如：${r}窝在窗边书桌旁喝冰拿铁，阳光洒在发梢上，抬头冲镜头轻轻笑`,
              value: g,
              onChange: (C) => w(C.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 8, padding: "10px 12px", borderRadius: "var(--cw-radius-sm)", background: "var(--cw-surface-muted)" }, children: [
          /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, fontWeight: 600, color: "var(--cw-ink-2)" }, children: "参考素材（直连「衣柜与素材」库；● 表示已有参考图；服饰全不选时自动沿用此刻穿着）" }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)", minWidth: 42 }, children: "人物：" }),
            d.libraryOptions.characters.length === 0 ? /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: "暂无人物卡" }) : d.libraryOptions.characters.map((C) => /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: `cw-chip${Q.includes(C.name) ? " is-active" : ""}`,
                style: { padding: "2px 9px", fontSize: 11.5 },
                onClick: () => Nt(Q, C.name, G),
                children: [
                  C.hasImage ? "● " : "○ ",
                  C.name
                ]
              },
              C.id
            ))
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)", minWidth: 42 }, children: "服饰：" }),
            d.libraryOptions.outfits.length === 0 ? /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: "暂无衣柜服饰" }) : d.libraryOptions.outfits.map((C) => /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: `cw-chip${O.includes(C.name) ? " is-active" : ""}`,
                style: { padding: "2px 9px", fontSize: 11.5 },
                onClick: () => Nt(O, C.name, P),
                children: [
                  C.hasImage ? "● " : "○ ",
                  C.name
                ]
              },
              C.id
            )),
            O.length === 0 && d.currentOutfit && d.settings.autoWearFromWardrobe && /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
              "（将自动沿用此刻穿着：",
              d.currentOutfit,
              "）"
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsxs("div", { style: { display: "inline-flex", alignItems: "center", gap: 6 }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)", minWidth: 42 }, children: "场景：" }),
              /* @__PURE__ */ l.jsxs("select", { className: "cw-input", style: { width: 170 }, value: ae, onChange: (C) => _(C.target.value), children: [
                /* @__PURE__ */ l.jsx("option", { value: "", children: "（不指定 / 随情境）" }),
                d.libraryOptions.scenes.map((C) => /* @__PURE__ */ l.jsxs("option", { value: C.name, children: [
                  C.hasImage ? "● " : "○ ",
                  C.name
                ] }, C.id))
              ] })
            ] }),
            d.libraryOptions.props.length > 0 && /* @__PURE__ */ l.jsxs("div", { style: { display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
              /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "道具：" }),
              d.libraryOptions.props.map((C) => /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: `cw-chip${ee.includes(C.name) ? " is-active" : ""}`,
                  style: { padding: "2px 9px", fontSize: 11.5 },
                  onClick: () => Nt(ee, C.name, ge),
                  children: [
                    C.hasImage ? "● " : "○ ",
                    C.name
                  ]
                },
                C.id
              ))
            ] })
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }, children: [
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 3 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "情境" }),
            /* @__PURE__ */ l.jsxs("select", { className: "cw-input", value: xe, onChange: (C) => ze(C.target.value), children: [
              /* @__PURE__ */ l.jsx("option", { value: "", children: "（不选）" }),
              d.presets.situations.map((C) => /* @__PURE__ */ l.jsx("option", { value: C.name, children: C.name }, C.id))
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 3 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "神态" }),
            /* @__PURE__ */ l.jsxs("select", { className: "cw-input", value: ne, onChange: (C) => le(C.target.value), children: [
              /* @__PURE__ */ l.jsx("option", { value: "", children: "（不选）" }),
              d.presets.expressions.map((C) => /* @__PURE__ */ l.jsx("option", { value: C.name, children: C.name }, C.id))
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 3 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "动作" }),
            /* @__PURE__ */ l.jsxs("select", { className: "cw-input", value: J, onChange: (C) => Y(C.target.value), children: [
              /* @__PURE__ */ l.jsx("option", { value: "", children: "（不选）" }),
              d.presets.poses.map((C) => /* @__PURE__ */ l.jsx("option", { value: C.name, children: C.name }, C.id))
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 3 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "镜头" }),
            /* @__PURE__ */ l.jsxs("select", { className: "cw-input", value: h, onChange: (C) => $(C.target.value), children: [
              /* @__PURE__ */ l.jsx("option", { value: "", children: "（不选）" }),
              d.presets.shots.map((C) => /* @__PURE__ */ l.jsx("option", { value: C.name, children: C.name }, C.id))
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 3 }, children: [
            /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "光线" }),
            /* @__PURE__ */ l.jsxs("select", { className: "cw-input", value: R, onChange: (C) => ce(C.target.value), children: [
              /* @__PURE__ */ l.jsx("option", { value: "", children: "（随情境默认）" }),
              d.presets.lights.map((C) => /* @__PURE__ */ l.jsx("option", { value: C.name, children: C.name }, C.id))
            ] })
          ] })
        ] }),
        T && /* @__PURE__ */ l.jsxs(
          "div",
          {
            className: "cw-stack-sm",
            style: {
              gap: 9,
              padding: "10px 12px",
              borderRadius: "var(--cw-radius-sm)",
              background: "var(--cw-surface-muted)",
              border: "1px solid var(--cw-border)"
            },
            children: [
              /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, fontWeight: 600, color: "var(--cw-ink-2)" }, children: "本地 ComfyUI 可选参数（角色/服饰 LoRA 会按当前架构自动联动，这里仅做单次微调或重绘）" }),
              /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "1.5fr 140px 1.4fr", gap: 8 }, children: [
                /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 3 }, children: [
                  /* @__PURE__ */ l.jsx("span", { style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: "单次追加负面词（会拼在档案默认负面词后）" }),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "text",
                      className: "cw-input",
                      placeholder: "留空则仅用档案默认负面词",
                      value: ke,
                      onChange: (C) => Be(C.target.value)
                    }
                  )
                ] }),
                /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 3 }, children: [
                  /* @__PURE__ */ l.jsx("span", { style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: "随机种子 Seed" }),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "text",
                      className: "cw-input",
                      placeholder: "留空随机",
                      value: Oe,
                      onChange: (C) => oe(C.target.value.replace(/[^\d]/g, "").slice(0, 16))
                    }
                  )
                ] }),
                /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 3 }, children: [
                  /* @__PURE__ */ l.jsx("span", { style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: "临时叠加画风 LoRA（文件名:权重 或 文件名:权重:激活词，已识别的激活词会自动带入）" }),
                  /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6 }, children: [
                    /* @__PURE__ */ l.jsx(
                      "input",
                      {
                        type: "text",
                        className: "cw-input",
                        style: { flex: 1, minWidth: 0 },
                        placeholder: "如 style.safetensors:0.75 或 style.safetensors:0.75:触发词",
                        value: we,
                        onChange: (C) => Qe(C.target.value)
                      }
                    ),
                    rt?.loras && rt.loras.length > 0 && /* @__PURE__ */ l.jsxs(
                      "select",
                      {
                        className: "cw-input",
                        style: { width: 120, flexShrink: 0 },
                        value: "",
                        title: "从本机 LoRA 列表快捷追加（自动套用已识别权重与激活词）",
                        onChange: (C) => {
                          const ve = C.target.value;
                          if (!ve) return;
                          const wt = rt.loraMeta?.[ve]?.strength ?? 0.75, ba = `${ve}:${wt}`;
                          Qe((as) => as.trim() ? `${as.trim()}, ${ba}` : ba);
                        },
                        children: [
                          /* @__PURE__ */ l.jsx("option", { value: "", children: "+选 LoRA" }),
                          rt.loras.map((C) => {
                            const ve = rt.loraMeta?.[C]?.trigger;
                            return /* @__PURE__ */ l.jsx("option", { value: C, children: ve ? `${C}（${ve}）` : C }, C);
                          })
                        ]
                      }
                    )
                  ] })
                ] })
              ] }),
              /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", paddingTop: 4, borderTop: "1px dashed var(--cw-border)" }, children: [
                /* @__PURE__ */ l.jsx(
                  "input",
                  {
                    ref: _t,
                    type: "file",
                    accept: "image/*",
                    style: { display: "none" },
                    onChange: (C) => {
                      const ve = C.target.files?.[0];
                      if (C.target.value = "", !ve) return;
                      const Re = new FileReader();
                      Re.onload = () => {
                        if (typeof Re.result == "string") {
                          const wt = Re.result;
                          at(wt), me(wt), tt("");
                          const ba = new Image();
                          ba.onload = () => {
                            if (ba.naturalWidth > 0 && ba.naturalHeight > 0) {
                              const as = by(ba.naturalWidth, ba.naturalHeight);
                              je(as.size);
                            }
                          }, ba.src = wt;
                        }
                      }, Re.readAsDataURL(ve);
                    }
                  }
                ),
                /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-2)", fontWeight: 600 }, children: "图生图重绘底图（可选）：" }),
                Ze || Le ? /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
                  it && /* @__PURE__ */ l.jsx(
                    "img",
                    {
                      src: it,
                      alt: "重绘底图",
                      style: { width: 34, height: 34, objectFit: "cover", borderRadius: 4, border: "1px solid var(--cw-border)" }
                    }
                  ),
                  /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: Ze || "已上传本地底图" }),
                  /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }, children: [
                    /* @__PURE__ */ l.jsxs("span", { children: [
                      "重绘幅度 Denoise：",
                      Pe.toFixed(2)
                    ] }),
                    /* @__PURE__ */ l.jsx(
                      "input",
                      {
                        type: "range",
                        min: 0.1,
                        max: 0.95,
                        step: 0.05,
                        value: Pe,
                        onChange: (C) => kt(Number(C.target.value))
                      }
                    )
                  ] }),
                  /* @__PURE__ */ l.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "cw-btn is-ghost is-sm",
                      onClick: () => {
                        tt(""), me(""), at("");
                      },
                      children: [
                        /* @__PURE__ */ l.jsx(uo, { size: 12 }),
                        " 清除底图"
                      ]
                    }
                  )
                ] }) : /* @__PURE__ */ l.jsxs(l.Fragment, { children: [
                  /* @__PURE__ */ l.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "cw-btn is-ghost is-sm",
                      onClick: () => _t.current?.click(),
                      children: [
                        /* @__PURE__ */ l.jsx(Iy, { size: 12 }),
                        " 上传底图重绘"
                      ]
                    }
                  ),
                  /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: "也可在「历史相册」里对任意照片点「本地重绘」一键带入" })
                ] })
              ] })
            ]
          }
        ),
        d.settings.qq.mode !== "off" && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "checkbox",
                checked: z,
                onChange: (C) => ie(C.target.checked)
              }
            ),
            /* @__PURE__ */ l.jsxs("span", { children: [
              "画完顺手发往 QQ（",
              d.settings.qq.mode === "onebot" ? d.settings.qq.defaultTarget || "需配置默认目标" : "镜像到 QQ 图库",
              "）"
            ] })
          ] }),
          z && d.settings.qq.mode === "onebot" && /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              style: { maxWidth: 260 },
              placeholder: "随图附带一句话（可选）",
              value: q,
              onChange: (C) => Z(C.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", disabled: $e || L, onClick: () => void ht(), children: [
            /* @__PURE__ */ l.jsx(Nn, { size: 13 }),
            " ",
            $e ? "拼词中…" : "预览拼词（不花钱）"
          ] }),
          /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-primary is-sm", disabled: L, onClick: () => void It(), children: [
            /* @__PURE__ */ l.jsx(ja, { size: 13 }),
            " ",
            L ? T ? "本地 ComfyUI 生成中…" : "正在云端出图…" : Ze || Le ? "开始本地重绘" : "开始生成"
          ] })
        ] })
      ] }),
      Me && /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 8 }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }, children: [
          /* @__PURE__ */ l.jsx("b", { style: { fontSize: 13 }, children: Me.backend === "comfyui" ? `本地 ComfyUI 拼词预览（${Me.arch || "custom"} · ${Me.promptMode === "direct" ? "自由直写" : "自动补描述"} · ${Me.loras?.length ?? 0} LoRA · ${Me.refs.length} 参考图）` : `最终拼出的云端提示词（共 ${Me.refs.length} 张参考图）` }),
          Me.outfitNote && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-accent", children: Me.outfitNote })
        ] }),
        Me.triggers && Me.triggers.length > 0 && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "自动激活触发词：" }),
          Me.triggers.map((C) => /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-ok", children: C }, C))
        ] }),
        Me.loras && Me.loras.length > 0 && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "将自动挂载 LoRA：" }),
          Me.loras.map((C) => /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", children: [
            C.file,
            "（权重 ",
            C.strength,
            "）"
          ] }, C.file))
        ] }),
        /* @__PURE__ */ l.jsx(
          "pre",
          {
            style: {
              margin: 0,
              padding: "10px 12px",
              borderRadius: "var(--cw-radius-sm)",
              background: "var(--cw-surface-muted)",
              whiteSpace: "pre-wrap",
              fontSize: 12,
              lineHeight: 1.55,
              color: "var(--cw-ink-2)"
            },
            children: Me.prompt
          }
        ),
        Me.negative && /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: [
          /* @__PURE__ */ l.jsx("b", { children: "负面词：" }),
          Me.negative
        ] })
      ] }),
      xt && xt.records.length > 0 && /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { borderColor: "var(--cw-accent)", gap: 10 }, children: [
        /* @__PURE__ */ l.jsx("b", { style: { fontSize: 13.5 }, children: "本次生成结果" }),
        /* @__PURE__ */ l.jsx("div", { className: "cw-studio-grid", children: xt.records.map((C) => {
          const ve = Qt[C.id] || "";
          return /* @__PURE__ */ l.jsxs("article", { className: "cw-studio-card", children: [
            /* @__PURE__ */ l.jsx("div", { className: "cw-studio-thumb", onClick: () => ve && ia({ url: ve, record: C }), children: ve ? /* @__PURE__ */ l.jsx("img", { src: ve, alt: C.prompt }) : /* @__PURE__ */ l.jsx(ki, { size: 28 }) }),
            /* @__PURE__ */ l.jsxs("div", { className: "cw-studio-card-body", children: [
              /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: "var(--cw-ink-2)" }, children: C.filename }),
              /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, marginTop: 4 }, children: [
                d.settings.qq.mode !== "off" && /* @__PURE__ */ l.jsxs(
                  "button",
                  {
                    type: "button",
                    className: "cw-btn is-sm",
                    disabled: Et === C.id,
                    onClick: () => void kl(C.id),
                    children: [
                      /* @__PURE__ */ l.jsx(ol, { size: 12 }),
                      " ",
                      Et === C.id ? "发送中…" : "发 QQ"
                    ]
                  }
                ),
                ve && /* @__PURE__ */ l.jsxs("a", { className: "cw-btn is-ghost is-sm", href: ve, download: C.filename, children: [
                  /* @__PURE__ */ l.jsx(Ip, { size: 12 }),
                  " 下载"
                ] })
              ] })
            ] })
          ] }, C.id);
        }) })
      ] })
    ] }),
    S === "gallery" && d && (d.gallery.length === 0 ? /* @__PURE__ */ l.jsxs("div", { className: "cw-card", style: { padding: 28, textAlign: "center", color: "var(--cw-ink-3)" }, children: [
      "相册还是空的，去「试画工坊」拍第一张，或者让",
      r,
      "在聊天里顺手画一张吧～"
    ] }) : /* @__PURE__ */ l.jsx("div", { className: "cw-studio-grid", children: d.gallery.map((C) => {
      const ve = Qt[C.id] || "";
      return /* @__PURE__ */ l.jsxs("article", { className: "cw-studio-card", children: [
        /* @__PURE__ */ l.jsxs(
          "div",
          {
            className: "cw-studio-thumb",
            onClick: () => {
              ve ? ia({ url: ve, record: C }) : pe(C.id);
            },
            children: [
              ve ? /* @__PURE__ */ l.jsx("img", { src: ve, alt: C.prompt }) : /* @__PURE__ */ l.jsx(ki, { size: 28 }),
              C.width && C.height && /* @__PURE__ */ l.jsxs("span", { className: "cw-studio-img-count", children: [
                C.width,
                "×",
                C.height
              ] })
            ]
          }
        ),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-studio-card-body", children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }, children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: Sj(C.createdAt) }),
            /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: C.profileName })
          ] }),
          /* @__PURE__ */ l.jsx(
            "div",
            {
              style: {
                fontSize: 12.5,
                color: "var(--cw-ink)",
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden"
              },
              children: C.prompt
            }
          ),
          (C.outfits.length > 0 || C.scene || C.qqNote) && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4, flexWrap: "wrap" }, children: [
            C.outfits.map((Re) => /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: Re }, Re)),
            C.scene && /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: C.scene }),
            C.qqNote && /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: C.qqNote })
          ] }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginTop: "auto", paddingTop: 6 }, children: [
            /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4, flexWrap: "wrap" }, children: [
              /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-ghost is-sm",
                  title: "用本地 ComfyUI 以此图为底图进行图生图重绘",
                  onClick: () => Ve(C),
                  children: [
                    /* @__PURE__ */ l.jsx(ro, { size: 11 }),
                    " 重绘"
                  ]
                }
              ),
              d.settings.qq.mode !== "off" && /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-ghost is-sm",
                  disabled: Et === C.id,
                  onClick: () => void kl(C.id),
                  children: [
                    /* @__PURE__ */ l.jsx(ol, { size: 11 }),
                    " 发QQ"
                  ]
                }
              ),
              ve && /* @__PURE__ */ l.jsx("a", { className: "cw-btn is-ghost is-sm", href: ve, download: C.filename, children: /* @__PURE__ */ l.jsx(Ip, { size: 11 }) })
            ] }),
            /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-danger is-sm",
                onClick: () => void Oi(C),
                title: "删除这张照片",
                children: /* @__PURE__ */ l.jsx(Gt, { size: 11 })
              }
            )
          ] })
        ] })
      ] }, C.id);
    }) })),
    S === "profiles" && d && /* @__PURE__ */ l.jsx(
      jj,
      {
        settings: d.settings,
        profileKeyMasks: d.profileKeyMasks,
        profileKeyStatuses: d.profileKeyStatuses,
        comfyWorkflows: d.comfyWorkflows ?? [],
        comfyProbe: rt,
        comfyProbing: ue,
        saving: U,
        onSaveSettings: Di,
        onSaveKey: Ri,
        onTestProfile: (C) => c.invoke("studio_imggen_test_profile", [C]),
        onProbeComfy: re,
        onFreeComfy: de,
        onImportWorkflow: Ee,
        onDeleteWorkflow: Ie,
        onPickWorkflowFile: c.pickPath ? () => c.pickPath({ kind: "file", title: "选择 ComfyUI 工作流 JSON 文件" }) : void 0
      },
      JSON.stringify(d.settings.profiles.map((C) => C.id)) + d.settings.activeProfileId
    ),
    S === "delivery" && d && /* @__PURE__ */ l.jsx(
      bj,
      {
        petName: r,
        defaultGalleryDir: d.defaultGalleryDir,
        settings: d.settings,
        onebotTokenMask: d.onebotTokenMask,
        saving: U,
        onPickDirectory: c.pickPath ? (C, ve) => c.pickPath({ kind: "directory", title: C, currentPath: ve }) : void 0,
        onSaveSettings: Di,
        onSaveOnebotToken: zn,
        onTestQq: () => c.invoke("studio_imggen_test_qq")
      },
      JSON.stringify(d.settings.qq) + (d.settings.galleryDir || "") + String(d.settings.returnBlobToSession) + String(d.settings.compressRefs) + String(d.settings.compressRefMaxEdge) + String(d.settings.comfyAsyncTool) + String(d.settings.comfyFreeBeforeArchSwitch) + String(d.settings.comfyRestartOnArchSwitch) + (d.settings.comfyLaunchCommand || "")
    ),
    S === "presets" && d && /* @__PURE__ */ l.jsx(
      Nj,
      {
        presets: d.presets,
        loraCatalog: d.loraCatalog ?? {},
        comfyProbe: rt,
        comfyProbing: ue,
        saving: U,
        onSavePresets: ts,
        onResetPresets: go,
        onSaveLoraCatalog: Ye,
        onProbeComfy: () => {
          const C = d.settings.profiles.find((ve) => ve.backend === "comfyui");
          return re(C?.comfyUrl);
        }
      },
      JSON.stringify(d.presets)
    ),
    Rt && /* @__PURE__ */ l.jsx("div", { className: "cw-studio-lightbox", onClick: () => ia(null), children: /* @__PURE__ */ l.jsxs(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          gap: 10,
          alignItems: "center",
          maxWidth: "min(92vw, 1000px)",
          maxHeight: "90vh"
        },
        onClick: (C) => C.stopPropagation(),
        children: [
          /* @__PURE__ */ l.jsx("img", { src: Rt.url, alt: Rt.record?.prompt || "生图预览", style: { maxHeight: "72vh" } }),
          Rt.record && /* @__PURE__ */ l.jsxs(
            "div",
            {
              style: {
                width: "100%",
                padding: "10px 14px",
                borderRadius: "var(--cw-radius-md)",
                background: "var(--cw-surface)",
                color: "var(--cw-ink)",
                fontSize: 12,
                maxHeight: "16vh",
                overflow: "auto"
              },
              children: [
                /* @__PURE__ */ l.jsxs("div", { style: { fontWeight: 600, marginBottom: 4 }, children: [
                  Rt.record.filename,
                  " · ",
                  Rt.record.profileName,
                  "（",
                  Rt.record.model,
                  "） · 参考图 ",
                  Rt.record.refCount,
                  " 张"
                ] }),
                /* @__PURE__ */ l.jsx("div", { style: { whiteSpace: "pre-wrap", color: "var(--cw-ink-2)" }, children: Rt.record.composedPrompt })
              ]
            }
          )
        ]
      }
    ) })
  ] });
}
const io = [
  { id: "characters", label: "人物人设", hint: "角色正面封面、外貌特征、情境穿搭与 LoRA", icon: K0 },
  { id: "outfits", label: "服饰衣柜", hint: "服装款式、季节场合与服饰参考图", icon: yd },
  { id: "scenes", label: "场景库", hint: "空间陈设、光线氛围与场景参考图", icon: F1 },
  { id: "props", label: "道具库", hint: "常伴物件、饰品与道具参考图", icon: u0 }
], Ny = ["春", "夏", "秋", "冬", "四季"], Sy = ["居家", "外出", "睡眠", "工作", "约会", "舞台", "运动"], Cy = ["all", "illustrious", "anima", "moss", "krea2", "qwen"], Pl = "__cw_custom_opt__";
function kj(c) {
  return Object.entries(c).map(([r, d]) => `${r}=${d}`).join(", ");
}
function zj(c) {
  return Object.entries(c).map(([r, d]) => ({
    arch: r,
    file: d.file,
    strength: d.strength !== void 0 ? String(d.strength) : "0.8",
    trigger: d.trigger ?? ""
  }));
}
function _j(c) {
  const r = {};
  for (const d of c) {
    const u = d.arch.trim().toLowerCase().replace(/[^\w-]/g, ""), p = d.file.trim(), y = d.trigger.trim();
    if (!u || !p && !y) continue;
    const U = Number(d.strength);
    r[u] = {
      file: p,
      ...p && Number.isFinite(U) ? { strength: U } : {},
      ...y ? { trigger: y } : {}
    };
  }
  return r;
}
function Tj(c) {
  return {
    isNew: !0,
    id: "",
    category: c,
    name: "",
    aliasesText: "",
    tagsText: "",
    seasons: [],
    occasions: [],
    desc: "",
    persona: "",
    expressions: "",
    defaultOutfit: "",
    outfitByContextText: "",
    loraRows: [],
    cover: "",
    images: []
  };
}
function bi(c) {
  return {
    isNew: !1,
    id: c.id,
    category: c.category,
    name: c.name,
    aliasesText: c.aliases.join(", "),
    tagsText: c.tags.join(", "),
    seasons: [...c.seasons],
    occasions: [...c.occasions],
    desc: c.desc,
    persona: c.persona,
    expressions: c.expressions,
    defaultOutfit: c.defaultOutfit,
    outfitByContextText: kj(c.outfitByContext),
    loraRows: zj(c.loras),
    cover: c.cover,
    images: [...c.images]
  };
}
function ky(c) {
  return new Promise((r, d) => {
    const u = new FileReader();
    u.onload = () => r(String(u.result || "")), u.onerror = () => d(new Error("读取本地图片失败")), u.readAsDataURL(c);
  });
}
function Mj(c) {
  if (!c) return "";
  try {
    const r = new Date(c), d = (u) => String(u).padStart(2, "0");
    return `${d(r.getMonth() + 1)}-${d(r.getDate())} ${d(r.getHours())}:${d(r.getMinutes())}`;
  } catch {
    return "";
  }
}
function Ej({ ctx: c, petDisplayName: r, refreshDashboard: d }) {
  const [u, p] = f.useState(null), [y, U] = f.useState(!0), [M, j] = f.useState(""), [b, N] = f.useState(""), [v, S] = f.useState("characters"), [H, A] = f.useState(""), [x, g] = f.useState(""), [w, Q] = f.useState(!1), [G, O] = f.useState({
    includeTags: !0,
    includeSeasonsOccasions: !0,
    includeDesc: !1,
    limit: 20
  }), [P, ae] = f.useState(!1), [_, ee] = f.useState(null), [ge, xe] = f.useState([]), [ze, ne] = f.useState(!1), [le, J] = f.useState(!1), [Y, h] = f.useState(!1), [$, R] = f.useState(""), [ce, W] = f.useState(!1), [je, Ce] = f.useState(!1), [Se, z] = f.useState({}), [ie, q] = f.useState({}), [Z, ke] = f.useState([]), [Be, Oe] = f.useState(!1), [oe, we] = f.useState(""), [Qe, Ze] = f.useState(""), [tt, it] = f.useState(""), [me, Le] = f.useState(!1), [at, Pe] = f.useState(""), [kt, _t] = f.useState({}), rt = f.useRef(/* @__PURE__ */ new Set()), I = f.useRef(null), ue = f.useCallback(async () => {
    U(!0), j("");
    try {
      const E = await c.invoke("studio_library_overview");
      if (c.signal.aborted) return;
      p(E), E.listConfig && O(E.listConfig);
    } catch (E) {
      c.signal.aborted || j(qe(E));
    } finally {
      c.signal.aborted || U(!1);
    }
  }, [c]);
  f.useEffect(() => {
    ue();
  }, [ue]);
  const fe = f.useCallback(
    async (E, pe, be) => {
      if (!pe || !be) return;
      const T = `${E}:${pe}:${be}`;
      if (!(kt[T] || rt.current.has(T))) {
        rt.current.add(T);
        try {
          const re = await c.invoke("studio_library_image", [E, pe, be]);
          if (c.signal.aborted) return;
          re?.ok && re.dataUrl && _t((D) => ({ ...D, [T]: re.dataUrl }));
        } catch {
        } finally {
          rt.current.delete(T);
        }
      }
    },
    [c, kt]
  );
  f.useEffect(() => {
    if (!u) return;
    const E = u.byCategory[v] ?? [];
    for (const be of E)
      be.cover && fe(be.category, be.id, be.cover);
    const pe = u.wardrobe.currentOutfitId;
    if (pe) {
      const be = u.byCategory.outfits.find((T) => T.id === pe);
      be?.cover && fe("outfits", be.id, be.cover);
    }
  }, [u, v, fe]), f.useEffect(() => {
    if (!(!_ || _.isNew || !_.id))
      for (const E of _.images)
        fe(_.category, _.id, E);
  }, [_, fe]);
  const Ne = f.useMemo(() => {
    const E = u?.byCategory[v] ?? [], pe = H.trim().toLowerCase();
    return E.filter((be) => v === "outfits" && x && !be.seasons.some((re) => re.includes(x)) ? !1 : pe ? [be.name, be.id, ...be.aliases, ...be.tags, ...be.occasions, be.desc].join(" ").toLowerCase().includes(pe) : !0);
  }, [u, v, H, x]), _e = f.useMemo(() => u?.wardrobe.currentOutfitId ? u.byCategory.outfits.find((E) => E.id === u.wardrobe.currentOutfitId) ?? null : null, [u]), $e = _e?.cover ? kt[`outfits:${_e.id}:${_e.cover}`] : "", We = (E) => {
    N(E), window.setTimeout(() => {
      N((pe) => pe === E ? "" : pe);
    }, 3200);
  }, Me = async () => {
    ae(!0), j("");
    try {
      const E = await c.invoke("studio_wardrobe_config_save", [G]);
      O(E.listConfig), p((pe) => pe && { ...pe, listConfig: E.listConfig }), We("已保存模型查衣柜返回配置（热生效）");
    } catch (E) {
      j(qe(E));
    } finally {
      ae(!1);
    }
  }, bt = f.useMemo(() => {
    const E = u?.byCategory.outfits[0], pe = E?.name || "星蓝日常裙", be = E?.seasons.length ? E.seasons : ["春", "秋"], T = E?.occasions.length ? E.occasions : ["外出", "约会"], re = E?.tags.length ? E.tags : ["蓝紫层叠短裙", "白色褶边袖", "四角星挂饰"], D = E?.desc || "蓝紫色层叠连衣裙，配白色褶边袖与虹彩四角星挂饰。", de = [];
    G.includeSeasonsOccasions && (be.length && de.push(`季节:${be.join("/")}`), T.length && de.push(`场合:${T.join("/")}`)), G.includeTags && re.length && de.push(`标签:${re.slice(0, 6).join("/")}`);
    const Ee = G.includeDesc ? ` — ${D.slice(0, 60)}${D.length > 60 ? "…" : ""}` : "";
    return `- ${pe}${de.length ? `（${de.join(" · ")}）` : ""}${Ee}`;
  }, [u, G]), L = async (E, pe) => {
    const be = E.trim();
    if (be) {
      Le(!0), j("");
      try {
        const T = await c.invoke("studio_wardrobe_wear", [
          { outfit: be, situation: pe?.trim() || void 0 }
        ]);
        p((re) => re && { ...re, wardrobe: T.wardrobe }), R(""), We(`已为${r}换上「${T.wardrobe.currentOutfit}」`), d();
      } catch (T) {
        j(qe(T));
      } finally {
        Le(!1);
      }
    }
  }, De = () => {
    ee(Tj(v)), xe([]), ne(!1), Ce(!1), z({}), j("");
  }, xt = (E) => {
    ee(bi(E)), xe([]), ne(Object.keys(E.loras).length > 0), z({}), q({}), Ce(!1), z({}), j("");
  }, Dt = async () => {
    if (_) {
      if (!_.name.trim()) {
        j("请先填写条目名称");
        return;
      }
      J(!0), j("");
      try {
        const E = await c.invoke("studio_entry_save", [
          {
            category: _.category,
            id: _.isNew ? void 0 : _.id,
            name: _.name.trim(),
            aliases: _.aliasesText,
            tags: _.tagsText,
            seasons: _.seasons,
            occasions: _.occasions,
            desc: _.desc,
            persona: _.persona,
            expressions: _.expressions,
            defaultOutfit: _.defaultOutfit,
            outfitByContext: _.outfitByContextText,
            loras: _j(_.loraRows),
            cover: _.cover || void 0
          }
        ]);
        let pe = E.entry, be = E.byCategory, T = E.problems;
        if (ge.length > 0) {
          for (let re = 0; re < ge.length; re += 1) {
            const D = ge[re], de = await c.invoke("studio_entry_upload_image", [
              pe.category,
              pe.id,
              { dataUrl: D.dataUrl, filename: D.filename, setAsCover: re === 0 && pe.images.length === 0 }
            ]);
            pe = de.entry, be = de.byCategory, T = de.problems;
          }
          xe([]);
        }
        p((re) => re && { ...re, byCategory: be, problems: T }), ee(bi(pe)), We(`已保存「${pe.name}」`);
      } catch (E) {
        j(qe(E));
      } finally {
        J(!1);
      }
    }
  }, Qt = async (E) => {
    if (!E || E.length === 0 || !_) return;
    const pe = Array.from(E).slice(0, 8);
    h(!0), j("");
    try {
      if (_.isNew) {
        const D = [];
        for (const de of pe) {
          const Ee = await ky(de);
          D.push({ dataUrl: Ee, filename: de.name });
        }
        xe((de) => [...de, ...D].slice(0, 8)), We(`已暂存 ${D.length} 张参考图，点击保存条目后写入本地库`);
        return;
      }
      let be = null, T = null, re = [];
      for (let D = 0; D < pe.length; D += 1) {
        const de = pe[D], Ee = await ky(de), Ie = await c.invoke("studio_entry_upload_image", [
          _.category,
          _.id,
          { dataUrl: Ee, filename: de.name, setAsCover: D === 0 && _.images.length === 0 }
        ]);
        be = Ie.entry, T = Ie.byCategory, re = Ie.problems, _t((Ye) => ({
          ...Ye,
          [`${Ie.entry.category}:${Ie.entry.id}:${Ie.filename}`]: Ee
        }));
      }
      be && T && (p((D) => D && { ...D, byCategory: T, problems: re }), ee(bi(be)), We(`已上传 ${pe.length} 张参考图`));
    } catch (be) {
      j(qe(be));
    } finally {
      h(!1), I.current && (I.current.value = "");
    }
  }, sa = async (E) => {
    if (!(!_ || _.isNew))
      try {
        const pe = await c.invoke("studio_entry_set_cover", [_.category, _.id, E]);
        p((be) => be && { ...be, byCategory: pe.byCategory, problems: pe.problems }), ee(bi(pe.entry)), We(`已将「${E}」设为封面参考图`);
      } catch (pe) {
        j(qe(pe));
      }
  }, lt = async (E) => {
    if (!(!_ || _.isNew))
      try {
        const pe = await c.invoke("studio_entry_remove_image", [_.category, _.id, E]);
        p((be) => be && { ...be, byCategory: pe.byCategory, problems: pe.problems }), ee(bi(pe.entry)), We(`已移除图片「${E}」`);
      } catch (pe) {
        j(qe(pe));
      }
  }, Rt = async () => {
    if (!(!_ || _.isNew || !(c.ui?.confirm ? await c.ui.confirm({
      title: `移入回收站：${_.name}`,
      body: "条目会安全移到素材库 .trash 目录，不会永久删除。确认移除吗？",
      danger: !0
    }) : window.confirm(`确认将「${_.name}」移入回收站吗？`))))
      try {
        const pe = await c.invoke("studio_entry_delete", [_.category, _.id]);
        p((be) => be && { ...be, byCategory: pe.byCategory, problems: pe.problems }), ee(null), We(`已将「${_.name}」移入回收站`);
      } catch (pe) {
        j(qe(pe));
      }
  }, ia = (E, pe) => {
    ee((be) => {
      if (!be) return be;
      const T = be[E], re = T.includes(pe) ? T.filter((D) => D !== pe) : [...T, pe];
      return { ...be, [E]: re };
    });
  }, Et = f.useMemo(
    () => (u?.byCategory.outfits ?? []).map((E) => E.name),
    [u]
  ), ca = f.useMemo(() => {
    const E = [...Sy], pe = new Set(E);
    for (const be of u?.byCategory.outfits ?? [])
      for (const T of be.occasions) {
        const re = T.trim();
        re && !pe.has(re) && (pe.add(re), E.push(re));
      }
    for (const be of _?.occasions ?? []) {
      const T = be.trim();
      T && !pe.has(T) && (pe.add(T), E.push(T));
    }
    return E;
  }, [u, _?.occasions]), zt = () => {
    const E = Qe.split(/[,，、\s]+/).map((pe) => pe.trim().slice(0, 20)).filter(Boolean);
    E.length !== 0 && (ee((pe) => {
      if (!pe) return pe;
      const be = [...pe.occasions];
      for (const T of E)
        be.includes(T) || be.push(T);
      return { ...pe, occasions: be };
    }), Ze(""));
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-studio-hero", children: [
      /* @__PURE__ */ l.jsx(
        "div",
        {
          className: "cw-studio-hero-thumb",
          onClick: () => {
            $e && Pe($e);
          },
          title: $e ? "点击查看大图" : "当前穿搭暂无参考图",
          children: $e ? /* @__PURE__ */ l.jsx("img", { src: $e, alt: u?.wardrobe.currentOutfit || "当前穿搭" }) : /* @__PURE__ */ l.jsx(yd, { size: 28 })
        }
      ),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 6, minWidth: 0 }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("span", { className: "cw-pill tone-accent", children: [
            /* @__PURE__ */ l.jsx(ja, { size: 11 }),
            " ",
            r,
            "此刻穿搭"
          ] }),
          /* @__PURE__ */ l.jsx("b", { style: { fontSize: 16 }, children: u?.wardrobe.currentOutfit || "尚未设定当前穿搭" }),
          u?.wardrobe.situation && /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: u.wardrobe.situation }),
          u?.wardrobe.changedAt ? /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
            "更新于 ",
            Mj(u.wardrobe.changedAt)
          ] }) : null
        ] }),
        /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)" }, children: "衣柜服饰与人物/场景/道具参考图同源存储在本地素材库中；日程规划与生图工坊都会直接读取这里的正名与封面图。" }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 2 }, children: [
          Et.length === 0 || ce ? /* @__PURE__ */ l.jsxs("div", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                style: { width: 200 },
                placeholder: "手填穿搭名称",
                value: $,
                onChange: (E) => R(E.target.value)
              }
            ),
            Et.length > 0 && /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-ghost is-sm",
                style: { padding: "4px 7px", fontSize: 11.5 },
                title: "切回从衣柜下拉选择",
                onClick: () => {
                  W(!1), Et.includes($) || R("");
                },
                children: "选衣柜"
              }
            )
          ] }) : /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-input",
              style: { width: 220 },
              value: Et.includes($) ? $ : "",
              onChange: (E) => {
                const pe = E.target.value;
                if (pe === Pl) {
                  W(!0), R("");
                  return;
                }
                R(pe);
              },
              children: [
                /* @__PURE__ */ l.jsx("option", { value: "", children: "-- 选择衣柜服饰换装 --" }),
                Et.map((E) => /* @__PURE__ */ l.jsx("option", { value: E, children: E }, E)),
                /* @__PURE__ */ l.jsx("option", { value: Pl, children: "✎ 手动输入临时穿搭…" })
              ]
            }
          ),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              style: { maxWidth: 145 },
              placeholder: "情境（可选，如 居家）",
              value: tt,
              onChange: (E) => it(E.target.value)
            }
          ),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-primary is-sm",
              disabled: me || !$.trim(),
              onClick: () => void L($, tt),
              children: [
                /* @__PURE__ */ l.jsx(fd, { size: 13 }),
                " 立即换装"
              ]
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 6, flexDirection: "column", alignItems: "flex-end" }, children: [
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: () => void ue(), disabled: y, children: [
          /* @__PURE__ */ l.jsx(Oa, { size: 13 }),
          " 刷新"
        ] }),
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-primary is-sm", onClick: De, children: [
          /* @__PURE__ */ l.jsx(qt, { size: 13 }),
          " 新增条目"
        ] })
      ] })
    ] }),
    M && /* @__PURE__ */ l.jsx(
      "div",
      {
        className: "cw-card",
        style: {
          padding: "10px 14px",
          borderColor: "var(--cw-rose)",
          color: "var(--cw-rose)",
          fontSize: 12.5
        },
        children: M
      }
    ),
    b && /* @__PURE__ */ l.jsx(
      "div",
      {
        className: "cw-card",
        style: {
          padding: "9px 14px",
          borderColor: "var(--cw-accent)",
          color: "var(--cw-ink)",
          fontSize: 12.5
        },
        children: b
      }
    ),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: w ? 10 : 0 }, children: [
      /* @__PURE__ */ l.jsxs(
        "div",
        {
          className: "cw-card-head",
          style: { marginBottom: 0, cursor: "pointer", userSelect: "none" },
          onClick: () => Q((E) => !E),
          children: [
            /* @__PURE__ */ l.jsxs("span", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }, children: [
              w ? /* @__PURE__ */ l.jsx(Wa, { size: 14 }) : /* @__PURE__ */ l.jsx(Aa, { size: 14 }),
              /* @__PURE__ */ l.jsx(Ei, { size: 13 }),
              r,
              "调用衣柜列表时的返回字段配置"
            ] }),
            /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: [
              G.includeTags ? "含自定义标签" : "",
              G.includeSeasonsOccasions ? "含季节场合" : "",
              G.includeDesc ? "含描述预览" : "不含长描述",
              `上限 ${G.limit} 条`
            ].filter(Boolean).join(" · ") })
          ]
        }
      ),
      w && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 10, paddingTop: 4 }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: [
          "图片与 LoRA 绝不塞进对话上下文；单条详情由",
          r,
          "按需调 ",
          /* @__PURE__ */ l.jsx("code", { children: 'companion_wardrobe(action="get")' }),
          " 精准读取。下面控制 ",
          /* @__PURE__ */ l.jsx("code", { children: "list" }),
          " 目录返回哪些精简字段："
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }, children: [
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "checkbox",
                checked: G.includeTags,
                onChange: (E) => O((pe) => ({ ...pe, includeTags: E.target.checked }))
              }
            ),
            /* @__PURE__ */ l.jsx("span", { children: "带自定义标签（推荐：用来简写服装大体样子）" })
          ] }),
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "checkbox",
                checked: G.includeSeasonsOccasions,
                onChange: (E) => O((pe) => ({ ...pe, includeSeasonsOccasions: E.target.checked }))
              }
            ),
            /* @__PURE__ */ l.jsx("span", { children: "带季节与场合" })
          ] }),
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "checkbox",
                checked: G.includeDesc,
                onChange: (E) => O((pe) => ({ ...pe, includeDesc: E.target.checked }))
              }
            ),
            /* @__PURE__ */ l.jsx("span", { children: "带外观描述预览（前 60 字）" })
          ] }),
          /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }, children: [
            /* @__PURE__ */ l.jsx("span", { children: "单次上限" }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "number",
                className: "cw-input",
                style: { width: 68 },
                min: 5,
                max: 50,
                value: G.limit,
                onChange: (E) => O((pe) => ({ ...pe, limit: Math.max(5, Math.min(50, Number(E.target.value) || 20)) }))
              }
            ),
            /* @__PURE__ */ l.jsx("span", { children: "条" })
          ] }),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-primary is-sm",
              disabled: P,
              onClick: () => void Me(),
              children: [
                /* @__PURE__ */ l.jsx(wa, { size: 12 }),
                " ",
                P ? "保存中…" : "保存配置"
              ]
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs(
          "div",
          {
            style: {
              fontSize: 12,
              padding: "8px 10px",
              borderRadius: "var(--cw-radius-sm)",
              background: "var(--cw-surface-muted)",
              border: "1px solid var(--cw-border)",
              color: "var(--cw-ink-2)"
            },
            children: [
              /* @__PURE__ */ l.jsxs("div", { style: { color: "var(--cw-ink-3)", marginBottom: 3 }, children: [
                "实时效果预览（",
                r,
                "调用 list 时看到的单行格式）："
              ] }),
              /* @__PURE__ */ l.jsx("code", { style: { wordBreak: "break-all" }, children: bt })
            ]
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { gap: 10 }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: io.map((E) => {
          const pe = E.icon, be = u?.byCategory[E.id]?.length ?? 0, T = v === E.id;
          return /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: `cw-chip${T ? " is-active" : ""}`,
              style: { display: "inline-flex", alignItems: "center", gap: 6 },
              onClick: () => {
                S(E.id), g("");
              },
              children: [
                /* @__PURE__ */ l.jsx(pe, { size: 13 }),
                /* @__PURE__ */ l.jsx("span", { children: E.label }),
                /* @__PURE__ */ l.jsx("span", { className: "cw-time", style: { opacity: 0.85 }, children: be })
              ]
            },
            E.id
          );
        }) }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsxs("div", { style: { position: "relative", display: "inline-flex", alignItems: "center" }, children: [
            /* @__PURE__ */ l.jsx(Sl, { size: 13, style: { position: "absolute", left: 9, color: "var(--cw-ink-3)" } }),
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                style: { paddingLeft: 28, width: 200 },
                placeholder: "搜名称、别名或标签…",
                value: H,
                onChange: (E) => A(E.target.value)
              }
            )
          ] }),
          /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-sm", onClick: De, children: [
            /* @__PURE__ */ l.jsx(qt, { size: 13 }),
            " 新建",
            io.find((E) => E.id === v)?.label
          ] })
        ] })
      ] }),
      v === "outfits" && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "季节筛选：" }),
        /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: `cw-chip${x ? "" : " is-active"}`,
            style: { padding: "2px 9px", fontSize: 11.5 },
            onClick: () => g(""),
            children: "全部"
          }
        ),
        Ny.map((E) => /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: `cw-chip${x === E ? " is-active" : ""}`,
            style: { padding: "2px 9px", fontSize: 11.5 },
            onClick: () => g(x === E ? "" : E),
            children: E
          },
          E
        ))
      ] })
    ] }),
    _ && /* @__PURE__ */ l.jsxs("section", { className: "cw-card cw-stack-sm", style: { borderColor: "var(--cw-accent)", gap: 12 }, children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-card-head", style: { marginBottom: 0 }, children: [
        /* @__PURE__ */ l.jsxs("h3", { className: "cw-card-title", style: { display: "inline-flex", alignItems: "center", gap: 6 }, children: [
          /* @__PURE__ */ l.jsx(Xp, { size: 14 }),
          _.isNew ? "新增" : "编辑",
          io.find((E) => E.id === _.category)?.label,
          !_.isNew && /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: _.id })
        ] }),
        /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-ghost is-sm", onClick: () => ee(null), children: [
          /* @__PURE__ */ l.jsx(uo, { size: 14 }),
          " 收起"
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }, children: [
        /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "名称（正名） *" }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              placeholder: _.category === "outfits" ? "如：星蓝居家毛衣" : _.category === "characters" ? "如：Gemini猫猫" : "填写正名",
              value: _.name,
              onChange: (E) => ee({ ..._, name: E.target.value })
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "别名（逗号分隔）" }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              placeholder: "如：常服, 居家服",
              value: _.aliasesText,
              onChange: (E) => ee({ ..._, aliasesText: E.target.value })
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "自定义标签（逗号分隔，可写大体样子方便挑选）" }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              placeholder: "如：蓝紫短裙, 褶边袖, 居家软萌",
              value: _.tagsText,
              onChange: (E) => ee({ ..._, tagsText: E.target.value })
            }
          )
        ] })
      ] }),
      _.category === "outfits" && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 8 }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600, color: "var(--cw-ink-2)" }, children: "适用季节：" }),
          Ny.map((E) => /* @__PURE__ */ l.jsx(
            "button",
            {
              type: "button",
              className: `cw-chip${_.seasons.includes(E) ? " is-active" : ""}`,
              style: { padding: "2px 10px", fontSize: 11.5 },
              onClick: () => ia("seasons", E),
              children: E
            },
            E
          ))
        ] }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600, color: "var(--cw-ink-2)" }, children: "适用场合：" }),
          ca.map((E) => {
            const pe = !Sy.includes(E);
            return /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: `cw-chip${_.occasions.includes(E) ? " is-active" : ""}`,
                style: { padding: "2px 10px", fontSize: 11.5 },
                title: pe ? "自定义场合标签（点击勾选或取消）" : void 0,
                onClick: () => ia("occasions", E),
                children: E
              },
              E
            );
          }),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                style: { width: 130, padding: "3px 8px", fontSize: 11.5 },
                placeholder: "+ 自定义场合",
                value: Qe,
                onChange: (E) => Ze(E.target.value),
                onKeyDown: (E) => {
                  E.key === "Enter" && (E.preventDefault(), zt());
                }
              }
            ),
            /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-ghost is-sm",
                style: { padding: "3px 8px", fontSize: 11.5 },
                disabled: !Qe.trim(),
                onClick: zt,
                children: "添加"
              }
            )
          ] })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
        /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: _.category === "outfits" ? "服装款式与细节描述（会参与生图提示词）" : _.category === "characters" ? "外貌特征描述（发色、瞳色、耳尾、饰物等，会参与生图提示词）" : "外观 / 空间与氛围描述（会参与生图提示词）" }),
        /* @__PURE__ */ l.jsx(
          "textarea",
          {
            className: "cw-input",
            rows: 3,
            placeholder: "尽量写清楚颜色、材质、剪裁或标志性特征，生图一致性会高很多…",
            value: _.desc,
            onChange: (E) => ee({ ..._, desc: E.target.value })
          }
        )
      ] }),
      (_.category === "characters" || _.category === "scenes") && /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }, children: [
        /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "默认服饰（未指定穿搭时自动搭配）" }),
          Et.length === 0 || je || _.defaultOutfit && !Et.includes(_.defaultOutfit) ? /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4, alignItems: "center" }, children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                type: "text",
                className: "cw-input",
                style: { flex: 1, minWidth: 0 },
                placeholder: "填写服饰名称",
                value: _.defaultOutfit,
                onChange: (E) => ee({ ..._, defaultOutfit: E.target.value })
              }
            ),
            Et.length > 0 && /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-ghost is-sm",
                style: { padding: "4px 7px", fontSize: 11.5 },
                onClick: () => Ce(!1),
                children: "选"
              }
            )
          ] }) : /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-input",
              value: _.defaultOutfit,
              onChange: (E) => {
                const pe = E.target.value;
                if (pe === Pl) {
                  Ce(!0);
                  return;
                }
                ee({ ..._, defaultOutfit: pe });
              },
              children: [
                /* @__PURE__ */ l.jsx("option", { value: "", children: "（不指定默认服饰）" }),
                Et.map((E) => /* @__PURE__ */ l.jsx("option", { value: E, children: E }, E)),
                /* @__PURE__ */ l.jsx("option", { value: Pl, children: "✎ 手动输入其他服饰名…" })
              ]
            }
          )
        ] }),
        _.category === "characters" && /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "情境穿搭映射（如 睡前=毛绒睡衣, 外出=常服）" }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              placeholder: "睡前=毛绒睡衣, 居家=针织衫",
              value: _.outfitByContextText,
              onChange: (E) => ee({ ..._, outfitByContextText: E.target.value })
            }
          )
        ] })
      ] }),
      _.category === "characters" && /* @__PURE__ */ l.jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }, children: [
        /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "神态与小习惯（会参与生图提示词）" }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              placeholder: "如：开心时尾巴会翘起来轻轻晃",
              value: _.expressions,
              onChange: (E) => ee({ ..._, expressions: E.target.value })
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("label", { className: "cw-stack-sm", style: { gap: 4 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: "人设备注（仅对话模型参考，不发给生图接口）" }),
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-input",
              placeholder: "可选备注",
              value: _.persona,
              onChange: (E) => ee({ ..._, persona: E.target.value })
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 8 }, children: [
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }, children: [
          /* @__PURE__ */ l.jsx("span", { style: { fontSize: 12, fontWeight: 600, color: "var(--cw-ink-2)" }, children: "参考图（封面图将作为默认生图主参考，三视图请务必把正面图设为封面）" }),
          /* @__PURE__ */ l.jsxs("div", { children: [
            /* @__PURE__ */ l.jsx(
              "input",
              {
                ref: I,
                type: "file",
                accept: "image/png,image/jpeg,image/webp,image/gif",
                multiple: !0,
                style: { display: "none" },
                onChange: (E) => void Qt(E.target.files)
              }
            ),
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-sm",
                disabled: Y,
                onClick: () => I.current?.click(),
                children: [
                  /* @__PURE__ */ l.jsx(Iy, { size: 13 }),
                  " ",
                  Y ? "上传中…" : "上传参考图"
                ]
              }
            )
          ] })
        ] }),
        _.isNew && ge.length > 0 && /* @__PURE__ */ l.jsx("div", { className: "cw-studio-gallery-strip", children: ge.map((E, pe) => /* @__PURE__ */ l.jsxs("div", { className: `cw-studio-gal-item${pe === 0 ? " is-cover" : ""}`, children: [
          /* @__PURE__ */ l.jsx("div", { className: "cw-studio-gal-pic", onClick: () => Pe(E.dataUrl), children: /* @__PURE__ */ l.jsx("img", { src: E.dataUrl, alt: E.filename }) }),
          /* @__PURE__ */ l.jsxs("div", { style: { padding: 6, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }, children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-time", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: pe === 0 ? "待设封面" : E.filename }),
            /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: "cw-btn is-ghost is-sm",
                style: { padding: "2px 5px" },
                onClick: () => xe((be) => be.filter((T, re) => re !== pe)),
                children: /* @__PURE__ */ l.jsx(uo, { size: 11 })
              }
            )
          ] })
        ] }, `${E.filename}-${pe}`)) }),
        !_.isNew && _.images.length > 0 && /* @__PURE__ */ l.jsx("div", { className: "cw-studio-gallery-strip", children: _.images.map((E) => {
          const pe = kt[`${_.category}:${_.id}:${E}`] || "", be = _.cover === E || !_.cover && _.images[0] === E;
          return /* @__PURE__ */ l.jsxs("div", { className: `cw-studio-gal-item${be ? " is-cover" : ""}`, children: [
            /* @__PURE__ */ l.jsx(
              "div",
              {
                className: "cw-studio-gal-pic",
                onClick: () => {
                  pe && Pe(pe);
                },
                title: E,
                children: pe ? /* @__PURE__ */ l.jsx("img", { src: pe, alt: E }) : /* @__PURE__ */ l.jsx(ki, { size: 20 })
              }
            ),
            /* @__PURE__ */ l.jsxs("div", { style: { padding: 6, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }, children: [
              /* @__PURE__ */ l.jsxs(
                "button",
                {
                  type: "button",
                  className: `cw-btn is-sm ${be ? "is-primary" : "is-ghost"}`,
                  style: { padding: "2px 6px", fontSize: 11 },
                  disabled: be,
                  onClick: () => void sa(E),
                  title: "将此图设为封面主参考图",
                  children: [
                    /* @__PURE__ */ l.jsx(L0, { size: 11 }),
                    " ",
                    be ? "封面" : "设封面"
                  ]
                }
              ),
              /* @__PURE__ */ l.jsx(
                "button",
                {
                  type: "button",
                  className: "cw-btn is-danger is-sm",
                  style: { padding: "2px 6px" },
                  onClick: () => void lt(E),
                  title: "删除这张参考图",
                  children: /* @__PURE__ */ l.jsx(Gt, { size: 11 })
                }
              )
            ] })
          ] }, E);
        }) }),
        !_.isNew && _.images.length === 0 && /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12, color: "var(--cw-ink-3)" }, children: "暂无参考图，点右上角「上传参考图」添加。" })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { style: { borderTop: "1px dashed var(--cw-border)", paddingTop: 8 }, children: [
        /* @__PURE__ */ l.jsxs(
          "button",
          {
            type: "button",
            className: "cw-btn is-ghost is-sm",
            style: { paddingLeft: 0 },
            onClick: () => ne((E) => !E),
            children: [
              ze ? /* @__PURE__ */ l.jsx(Wa, { size: 13 }) : /* @__PURE__ */ l.jsx(Aa, { size: 13 }),
              /* @__PURE__ */ l.jsx(Yy, { size: 13 }),
              "本地 ComfyUI LoRA 绑定（共 ",
              _.loraRows.length,
              " 项，供本地生图自动挂载）"
            ]
          }
        ),
        ze && /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", style: { gap: 7, marginTop: 8 }, children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: oe || "按架构绑定专属 LoRA 或纯触发词（选 all 且留空文件名 = 全部本地架构通用的纯激活词，如原装服装触发词）。" }),
            /* @__PURE__ */ l.jsxs(
              "button",
              {
                type: "button",
                className: "cw-btn is-ghost is-sm",
                disabled: Be,
                onClick: async () => {
                  Oe(!0), we("");
                  try {
                    const E = await c.invoke("studio_comfy_probe");
                    E?.online && Array.isArray(E.loras) ? (ke(E.loras), we(`已从本机 ComfyUI 拉取 ${E.loras.length} 个 LoRA，可直接下拉点选`)) : we(E?.error || "未检测到在线的本地 ComfyUI，仍可手动输入 LoRA 文件名");
                  } catch (E) {
                    we(`拉取失败：${qe(E)}`);
                  } finally {
                    Oe(!1);
                  }
                },
                children: [
                  /* @__PURE__ */ l.jsx(Oa, { size: 12 }),
                  " ",
                  Be ? "拉取中…" : "从本机 ComfyUI 拉取 LoRA"
                ]
              }
            )
          ] }),
          _.loraRows.map((E, pe) => {
            const be = !!Se[pe] || !!E.arch.trim() && !Cy.includes(E.arch.trim()), T = !!ie[pe] || Z.length === 0 || !!E.file.trim() && !Z.includes(E.file.trim());
            return /* @__PURE__ */ l.jsxs(
              "div",
              {
                style: {
                  display: "grid",
                  gridTemplateColumns: "minmax(125px, 155px) minmax(170px, 1.3fr) 74px minmax(110px, 1fr) auto",
                  gap: 6,
                  alignItems: "center"
                },
                children: [
                  be ? /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4, alignItems: "center", minWidth: 0 }, children: [
                    /* @__PURE__ */ l.jsx(
                      "input",
                      {
                        type: "text",
                        className: "cw-input",
                        style: { flex: 1, minWidth: 0 },
                        placeholder: "自定义架构名",
                        value: E.arch,
                        onChange: (re) => ee({
                          ..._,
                          loraRows: _.loraRows.map((D, de) => de === pe ? { ...D, arch: re.target.value } : D)
                        })
                      }
                    ),
                    /* @__PURE__ */ l.jsx(
                      "button",
                      {
                        type: "button",
                        className: "cw-btn is-ghost is-sm",
                        style: { padding: "4px 6px", fontSize: 11 },
                        title: "切回常用架构下拉",
                        onClick: () => z((re) => ({ ...re, [pe]: !1 })),
                        children: "选"
                      }
                    )
                  ] }) : /* @__PURE__ */ l.jsxs(
                    "select",
                    {
                      className: "cw-input",
                      value: E.arch,
                      onChange: (re) => {
                        const D = re.target.value;
                        if (D === Pl) {
                          z((de) => ({ ...de, [pe]: !0 }));
                          return;
                        }
                        ee({
                          ..._,
                          loraRows: _.loraRows.map((de, Ee) => Ee === pe ? { ...de, arch: D } : de)
                        });
                      },
                      children: [
                        Cy.map((re) => /* @__PURE__ */ l.jsx("option", { value: re, children: re === "all" ? "all（全部本地架构）" : re }, re)),
                        /* @__PURE__ */ l.jsx("option", { value: Pl, children: "✎ 自定义架构…" })
                      ]
                    }
                  ),
                  T ? /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4, alignItems: "center", minWidth: 0 }, children: [
                    /* @__PURE__ */ l.jsx(
                      "input",
                      {
                        type: "text",
                        className: "cw-input",
                        style: { flex: 1, minWidth: 0 },
                        placeholder: "LoRA 文件名（留空=仅附触发词）",
                        value: E.file,
                        onChange: (re) => ee({
                          ..._,
                          loraRows: _.loraRows.map((D, de) => de === pe ? { ...D, file: re.target.value } : D)
                        })
                      }
                    ),
                    Z.length > 0 && /* @__PURE__ */ l.jsx(
                      "button",
                      {
                        type: "button",
                        className: "cw-btn is-ghost is-sm",
                        style: { padding: "4px 6px", fontSize: 11 },
                        title: "切回本机 LoRA 下拉",
                        onClick: () => q((re) => ({ ...re, [pe]: !1 })),
                        children: "选"
                      }
                    )
                  ] }) : /* @__PURE__ */ l.jsxs(
                    "select",
                    {
                      className: "cw-input",
                      value: E.file,
                      onChange: (re) => {
                        const D = re.target.value;
                        if (D === Pl) {
                          q((de) => ({ ...de, [pe]: !0 }));
                          return;
                        }
                        ee({
                          ..._,
                          loraRows: _.loraRows.map((de, Ee) => Ee === pe ? { ...de, file: D } : de)
                        });
                      },
                      children: [
                        /* @__PURE__ */ l.jsx("option", { value: "", children: "（留空 · 仅附加触发词）" }),
                        Z.map((re) => /* @__PURE__ */ l.jsx("option", { value: re, children: re }, re)),
                        /* @__PURE__ */ l.jsx("option", { value: Pl, children: "✎ 手动输入文件名…" })
                      ]
                    }
                  ),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "text",
                      className: "cw-input",
                      placeholder: "权重 0.8",
                      value: E.strength,
                      onChange: (re) => ee({
                        ..._,
                        loraRows: _.loraRows.map((D, de) => de === pe ? { ...D, strength: re.target.value } : D)
                      })
                    }
                  ),
                  /* @__PURE__ */ l.jsx(
                    "input",
                    {
                      type: "text",
                      className: "cw-input",
                      placeholder: "触发词（可选）",
                      value: E.trigger,
                      onChange: (re) => ee({
                        ..._,
                        loraRows: _.loraRows.map((D, de) => de === pe ? { ...D, trigger: re.target.value } : D)
                      })
                    }
                  ),
                  /* @__PURE__ */ l.jsx(
                    "button",
                    {
                      type: "button",
                      className: "cw-btn is-danger is-sm",
                      onClick: () => {
                        z({}), ee({
                          ..._,
                          loraRows: _.loraRows.filter((re, D) => D !== pe)
                        });
                      },
                      children: /* @__PURE__ */ l.jsx(Gt, { size: 12 })
                    }
                  )
                ]
              },
              pe
            );
          }),
          /* @__PURE__ */ l.jsx("div", { children: /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-btn is-ghost is-sm",
              onClick: () => ee({
                ..._,
                loraRows: [..._.loraRows, { arch: "illustrious", file: "", strength: "0.8", trigger: "" }]
              }),
              children: [
                /* @__PURE__ */ l.jsx(qt, { size: 12 }),
                " 添加架构 LoRA 绑定"
              ]
            }
          ) })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx("div", { children: !_.isNew && /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-danger is-sm", onClick: () => void Rt(), children: [
          /* @__PURE__ */ l.jsx(Gt, { size: 13 }),
          " 移入回收站"
        ] }) }),
        /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8 }, children: [
          /* @__PURE__ */ l.jsx("button", { type: "button", className: "cw-btn is-ghost is-sm", onClick: () => ee(null), children: "取消" }),
          /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-primary is-sm", disabled: le, onClick: () => void Dt(), children: [
            /* @__PURE__ */ l.jsx(wa, { size: 13 }),
            " ",
            le ? "保存中…" : "保存条目"
          ] })
        ] })
      ] })
    ] }),
    y && !u ? /* @__PURE__ */ l.jsx("div", { className: "cw-card", style: { padding: 28, textAlign: "center", color: "var(--cw-ink-3)" }, children: "正在扫描衣柜与素材库…" }) : Ne.length === 0 ? /* @__PURE__ */ l.jsxs("div", { className: "cw-card", style: { padding: 28, textAlign: "center", color: "var(--cw-ink-3)" }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { marginBottom: 10 }, children: [
        "当前「",
        io.find((E) => E.id === v)?.label,
        "」还没有匹配的条目。"
      ] }),
      /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-primary is-sm", onClick: De, children: [
        /* @__PURE__ */ l.jsx(qt, { size: 13 }),
        " 添加第一条素材"
      ] })
    ] }) : /* @__PURE__ */ l.jsx("div", { className: "cw-studio-grid", children: Ne.map((E) => {
      const pe = E.cover && kt[`${E.category}:${E.id}:${E.cover}`] || "", be = E.category === "outfits" && !!u?.wardrobe.currentOutfit && (u?.wardrobe.currentOutfitId === E.id || u?.wardrobe.currentOutfit === E.name);
      return /* @__PURE__ */ l.jsxs("article", { className: `cw-studio-card${be ? " is-wearing" : ""}`, children: [
        /* @__PURE__ */ l.jsxs(
          "div",
          {
            className: "cw-studio-thumb",
            onClick: () => {
              pe ? Pe(pe) : xt(E);
            },
            children: [
              pe ? /* @__PURE__ */ l.jsx("img", { src: pe, alt: E.name }) : /* @__PURE__ */ l.jsx(ki, { size: 28 }),
              be && /* @__PURE__ */ l.jsx("span", { className: "cw-studio-wearing-badge", children: "穿着中" }),
              E.images.length > 0 && /* @__PURE__ */ l.jsxs("span", { className: "cw-studio-img-count", children: [
                E.images.length,
                " 张图"
              ] })
            ]
          }
        ),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-studio-card-body", children: [
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }, children: [
            /* @__PURE__ */ l.jsx("b", { style: { fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: E.name }),
            Object.keys(E.loras).length > 0 && /* @__PURE__ */ l.jsxs("span", { className: "cw-tag", title: "已绑定本地 ComfyUI LoRA", children: [
              "LoRA ",
              Object.keys(E.loras).length
            ] })
          ] }),
          (E.seasons.length > 0 || E.occasions.length > 0 || E.aliases.length > 0) && /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 4, flexWrap: "wrap" }, children: [
            E.seasons.map((T) => /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: T }, `s-${T}`)),
            E.occasions.slice(0, 3).map((T) => /* @__PURE__ */ l.jsx("span", { className: "cw-tag", children: T }, `o-${T}`)),
            E.aliases.slice(0, 2).map((T) => /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
              "#",
              T
            ] }, `a-${T}`))
          ] }),
          E.desc && /* @__PURE__ */ l.jsx(
            "div",
            {
              style: {
                fontSize: 12,
                color: "var(--cw-ink-3)",
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden"
              },
              children: E.desc
            }
          ),
          /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginTop: "auto", paddingTop: 6 }, children: [
            E.category === "outfits" ? /* @__PURE__ */ l.jsx(
              "button",
              {
                type: "button",
                className: `cw-btn is-sm ${be ? "is-ghost" : "is-primary"}`,
                disabled: me || be,
                onClick: () => void L(E.name),
                children: be ? "正在穿着" : "换上这套"
              }
            ) : /* @__PURE__ */ l.jsx("span", { className: "cw-time", children: E.defaultOutfit ? `默认：${E.defaultOutfit}` : "" }),
            /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-btn is-ghost is-sm", onClick: () => xt(E), children: [
              /* @__PURE__ */ l.jsx(Xp, { size: 12 }),
              " 编辑"
            ] })
          ] })
        ] })
      ] }, `${E.category}:${E.id}`);
    }) }),
    u?.root && /* @__PURE__ */ l.jsxs("div", { className: "cw-time", style: { textAlign: "right" }, children: [
      "本地素材库目录：",
      u.root,
      "（可直接拖放子文件夹或图片，刷新即识别）"
    ] }),
    at && /* @__PURE__ */ l.jsx("div", { className: "cw-studio-lightbox", onClick: () => Pe(""), children: /* @__PURE__ */ l.jsx("img", { src: at, alt: "参考图预览", onClick: (E) => E.stopPropagation() }) })
  ] });
}
const Aj = {
  none: "不重复",
  daily: "每天",
  weekly: "每周",
  monthly: "每月"
}, Oj = {
  low: "轻",
  normal: "普通",
  high: "重要"
};
function Dj({ ctx: c, refreshDashboard: r, petDisplayName: d }) {
  const u = d || "她", p = f.useMemo(() => ({
    promise: { label: "共同约定", tone: "tone-danger" },
    whisper: { label: `${u}小事`, tone: "tone-violet" },
    personal: { label: "个人待办", tone: "tone-info" }
  }), [u]), [y, U] = f.useState([]), [M, j] = f.useState(""), [b, N] = f.useState(!0), [v, S] = f.useState(!1), [H, A] = f.useState(""), [x, g] = f.useState(""), [w, Q] = f.useState("all"), [G, O] = f.useState("open"), [P, ae] = f.useState(""), [_, ee] = f.useState("personal"), [ge, xe] = f.useState(""), [ze, ne] = f.useState(""), [le, J] = f.useState("normal"), [Y, h] = f.useState("none"), [$, R] = f.useState(!0), ce = f.useCallback(async () => {
    N(!0), A("");
    try {
      const q = await c.invoke("todos_list");
      if (c.signal.aborted) return;
      U(Array.isArray(q?.items) ? q.items : []), j(q?.today || "");
    } catch (q) {
      c.signal.aborted || A(qe(q));
    } finally {
      c.signal.aborted || N(!1);
    }
  }, [c]);
  f.useEffect(() => {
    ce();
  }, [ce]);
  const W = f.useCallback(
    (q) => {
      if (q.status !== "open") return !1;
      if (q.dueDate && M) return q.dueDate < M;
      const Z = Ci(q.dueText);
      return Z !== null && Z > 0;
    },
    [M]
  ), je = f.useMemo(() => {
    const q = y.filter((Z) => Z.status === "open");
    return {
      open: q.length,
      overdue: q.filter(W).length,
      promise: q.filter((Z) => Z.track === "promise").length,
      whisper: q.filter((Z) => Z.track === "whisper").length,
      personal: q.filter((Z) => Z.track === "personal").length
    };
  }, [y, W]), Ce = f.useMemo(() => {
    const q = P.trim().toLowerCase();
    return y.filter((Z) => !(w !== "all" && Z.track !== w || G === "open" && Z.status !== "open" || G === "done" && Z.status === "open" || G === "overdue" && !W(Z) || q && !`${Z.text} ${Z.note || ""} ${Z.dueText || ""}`.toLowerCase().includes(q)));
  }, [y, w, G, P, W]), Se = async (q) => {
    if (q.preventDefault(), !!ge.trim()) {
      S(!0), g(""), A("");
      try {
        const Z = await c.invoke("todos_add", [{
          track: _,
          text: ge.trim(),
          dueDate: ze || void 0,
          priority: le,
          repeat: _ === "promise" ? "none" : Y,
          shareWithCompanion: $
        }]);
        U(Z.items), xe(""), ne(""), g(
          _ === "promise" ? "已写入共同约定，并同步记入记忆库。" : "已添加待办条目。"
        ), await r();
      } catch (Z) {
        A(qe(Z));
      } finally {
        S(!1);
      }
    }
  }, z = async (q) => {
    const Z = q.status === "done" ? "open" : "done";
    S(!0), g("");
    try {
      const ke = await c.invoke("todos_update", [{
        id: q.id,
        track: q.track,
        status: Z
      }]);
      U(ke.items), q.track === "promise" && g(Z === "done" ? "共同约定已标为完成，记忆库同步收尾。" : "已重新打开该共同约定。"), await r();
    } catch (ke) {
      A(qe(ke));
    } finally {
      S(!1);
    }
  }, ie = async (q) => {
    S(!0), g("");
    try {
      const Z = await c.invoke("todos_delete", [q.id, q.track]);
      U(Z.items), g(q.track === "promise" ? "已将该共同约定标为搁置（保留记忆原文）。" : "已删除待办条目。"), await r();
    } catch (Z) {
      A(qe(Z));
    } finally {
      S(!1);
    }
  };
  return /* @__PURE__ */ l.jsxs("div", { className: "cw-stack", children: [
    H && /* @__PURE__ */ l.jsx("div", { className: "cw-banner is-error", children: H }),
    x && /* @__PURE__ */ l.jsx("div", { className: "cw-banner", children: x }),
    /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-strip", style: { justifyContent: "space-between", alignItems: "center" }, children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 20, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: je.open }),
          /* @__PURE__ */ l.jsx("span", { children: "项进行中" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { style: { color: je.overdue > 0 ? "var(--cw-rose)" : void 0 }, children: je.overdue }),
          /* @__PURE__ */ l.jsx("span", { children: "项已过期" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: je.promise }),
          /* @__PURE__ */ l.jsx("span", { children: "条共同约定" })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: je.whisper }),
          /* @__PURE__ */ l.jsxs("span", { children: [
            "件",
            u,
            "小事"
          ] })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-stat-item", children: [
          /* @__PURE__ */ l.jsx("b", { children: je.personal }),
          /* @__PURE__ */ l.jsx("span", { children: "条个人待办" })
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("button", { type: "button", className: "cw-icon-btn", onClick: () => void ce(), disabled: b, children: [
        /* @__PURE__ */ l.jsx(Oa, { size: 14 }),
        " 刷新"
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("form", { onSubmit: (q) => void Se(q), className: "cw-card cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsxs(
          "select",
          {
            className: "cw-input",
            style: { width: 136 },
            value: _,
            onChange: (q) => ee(q.target.value),
            children: [
              /* @__PURE__ */ l.jsx("option", { value: "personal", children: "个人待办" }),
              /* @__PURE__ */ l.jsx("option", { value: "promise", children: "共同约定（入记忆）" }),
              /* @__PURE__ */ l.jsxs("option", { value: "whisper", children: [
                u,
                "小事"
              ] })
            ]
          }
        ),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "text",
            className: "cw-input",
            style: { flex: 1, minWidth: 200 },
            placeholder: _ === "promise" ? "写下和她约好的事（双向同步记忆库 thread）…" : _ === "whisper" ? `给${u}留一个以后可以接着玩的小念头…` : "新增一条个人待办或提醒…",
            value: ge,
            onChange: (q) => xe(q.target.value)
          }
        ),
        /* @__PURE__ */ l.jsxs("button", { type: "submit", className: "cw-btn is-primary", disabled: v || !ge.trim(), children: [
          /* @__PURE__ */ l.jsx(qt, { size: 14 }),
          " 添加"
        ] })
      ] }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", fontSize: 12.5 }, children: [
        /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, color: "var(--cw-ink-2)" }, children: [
          "日期",
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "date",
              className: "cw-input",
              style: { width: 148, padding: "4px 8px" },
              value: ze,
              onChange: (q) => ne(q.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, color: "var(--cw-ink-2)" }, children: [
          "重要度",
          /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-input",
              style: { width: 88, padding: "4px 8px" },
              value: le,
              onChange: (q) => J(q.target.value),
              children: [
                /* @__PURE__ */ l.jsx("option", { value: "low", children: "轻" }),
                /* @__PURE__ */ l.jsx("option", { value: "normal", children: "普通" }),
                /* @__PURE__ */ l.jsx("option", { value: "high", children: "重要" })
              ]
            }
          )
        ] }),
        _ !== "promise" && /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, color: "var(--cw-ink-2)" }, children: [
          "重复",
          /* @__PURE__ */ l.jsxs(
            "select",
            {
              className: "cw-input",
              style: { width: 96, padding: "4px 8px" },
              value: Y,
              onChange: (q) => h(q.target.value),
              children: [
                /* @__PURE__ */ l.jsx("option", { value: "none", children: "不重复" }),
                /* @__PURE__ */ l.jsx("option", { value: "daily", children: "每天" }),
                /* @__PURE__ */ l.jsx("option", { value: "weekly", children: "每周" }),
                /* @__PURE__ */ l.jsx("option", { value: "monthly", children: "每月" })
              ]
            }
          )
        ] }),
        _ === "personal" && /* @__PURE__ */ l.jsxs("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, color: "var(--cw-ink-2)", cursor: "pointer" }, children: [
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "checkbox",
              checked: $,
              onChange: (q) => R(q.target.checked)
            }
          ),
          "规划日程时让",
          u,
          "知晓"
        ] })
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { className: "cw-stack-sm", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-search-wrap", children: [
        /* @__PURE__ */ l.jsx("span", { className: "cw-search-icon", children: /* @__PURE__ */ l.jsx(Sl, { size: 15 }) }),
        /* @__PURE__ */ l.jsx(
          "input",
          {
            type: "search",
            className: "cw-input has-icon",
            placeholder: "搜索待办或约定关键词…",
            value: P,
            onChange: (q) => ae(q.target.value)
          }
        )
      ] }),
      /* @__PURE__ */ l.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: [
          ["all", "全部轨道"],
          ["promise", "共同约定"],
          ["whisper", `${u}小事`],
          ["personal", "个人待办"]
        ].map(([q, Z]) => /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: `cw-chip${w === q ? " is-active" : ""}`,
            onClick: () => Q(q),
            children: Z
          },
          q
        )) }),
        /* @__PURE__ */ l.jsx("div", { className: "cw-chips", children: [
          ["open", "进行中"],
          ["overdue", "已过期"],
          ["done", "已完成/搁置"],
          ["all", "全部"]
        ].map(([q, Z]) => /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: `cw-chip${G === q ? " is-active" : ""}`,
            onClick: () => O(q),
            children: Z
          },
          q
        )) })
      ] })
    ] }),
    b && y.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "正在读取三轨待办…" }) : Ce.length === 0 ? /* @__PURE__ */ l.jsx("div", { className: "cw-empty", children: "当前筛选条件下没有待办条目。" }) : /* @__PURE__ */ l.jsx("div", { className: "cw-stack-sm", style: { gap: 10 }, children: Ce.map((q) => {
      const Z = W(q), ke = q.status === "done", Be = q.status === "dropped", Oe = p[q.track];
      return /* @__PURE__ */ l.jsxs("article", { className: `cw-todo-row${ke || Be ? " is-done" : ""}`, children: [
        /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: `cw-todo-check${ke ? " is-checked" : ""}`,
            disabled: v,
            title: ke ? "标为未完成" : "标为已完成",
            onClick: () => void z(q),
            children: ke && /* @__PURE__ */ l.jsx(fd, { size: 13, strokeWidth: 2.6 })
          }
        ),
        /* @__PURE__ */ l.jsxs("div", { style: { flex: 1, minWidth: 0 }, children: [
          /* @__PURE__ */ l.jsxs("div", { className: "cw-card-meta", style: { marginBottom: 5 }, children: [
            /* @__PURE__ */ l.jsx("span", { className: `cw-pill ${Oe.tone}`, children: Oe.label }),
            q.priority === "high" && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-warn", children: Oj[q.priority] }),
            Z && /* @__PURE__ */ l.jsx("span", { className: "cw-pill tone-danger", children: "已过期" }),
            Be && /* @__PURE__ */ l.jsx("span", { className: "cw-pill", children: "已搁置" }),
            q.repeat !== "none" && /* @__PURE__ */ l.jsxs("span", { className: "cw-pill", children: [
              /* @__PURE__ */ l.jsx(b0, { size: 11 }),
              " ",
              Aj[q.repeat]
            ] }),
            (q.dueDate || q.dueText) && /* @__PURE__ */ l.jsxs("span", { className: "cw-time", children: [
              "日期：",
              q.dueDate || q.dueText
            ] })
          ] }),
          /* @__PURE__ */ l.jsx(
            "div",
            {
              className: "cw-prose",
              style: {
                fontSize: 14,
                textDecoration: ke || Be ? "line-through" : void 0
              },
              children: q.text
            }
          ),
          q.note && /* @__PURE__ */ l.jsx("div", { style: { fontSize: 12.5, color: "var(--cw-ink-3)", marginTop: 4 }, children: q.note })
        ] }),
        /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: "cw-btn is-ghost is-sm",
            style: { color: "var(--cw-ink-3)" },
            disabled: v,
            title: q.track === "promise" ? "搁置该共同约定（保留记忆原文）" : "删除待办",
            onClick: () => void ie(q),
            children: /* @__PURE__ */ l.jsx(Gt, { size: 14 })
          }
        )
      ] }, `${q.track}-${q.id}`);
    }) })
  ] });
}
const td = [
  {
    id: "now",
    title: "此刻",
    subtitle: "生活节律、状态读数与今日简况",
    group: "daily",
    icon: kn,
    layout: "wide",
    Component: dj
  },
  {
    id: "schedule",
    title: "日程",
    subtitle: "24h 连续分段计划、动态日型权重与能力工具口子",
    group: "daily",
    icon: dd,
    layout: "wide",
    Component: gj
  },
  {
    id: "calendar",
    title: "日历",
    subtitle: "聚合日程、实录、记忆情绪、手记与纪念日的时光月历",
    group: "daily",
    icon: bn,
    layout: "canvas",
    Component: yw
  },
  {
    id: "todo",
    title: "待办",
    subtitle: "共同约定（记忆联动）、跨天小事与个人待办",
    group: "daily",
    icon: D0,
    layout: "reading",
    badge: (c) => c?.relationship?.promises ? c.relationship.promises : null,
    Component: Dj
  },
  {
    id: "journal",
    title: "生活手记",
    subtitle: "她写下的日常片段与随笔",
    group: "daily",
    icon: po,
    layout: "reading",
    badge: (c) => c?.journal?.length ? c.journal.length : null,
    Component: gw
  },
  {
    id: "memory",
    title: "记忆库",
    subtitle: "完整记忆、观察视角、时间轴与关系脉络",
    group: "memory",
    icon: ja,
    layout: "wide",
    badge: (c) => c?.memory?.records ? c.memory.records : null,
    Component: rj
  },
  {
    id: "mind",
    title: "心理轨迹",
    subtitle: "主动决策、念头筛选与记忆写入记录",
    group: "memory",
    icon: ud,
    layout: "reading",
    Component: uj
  },
  {
    id: "bond",
    title: "关系与画像",
    subtitle: "亲密度、用户模型依据与人物信念表",
    group: "memory",
    icon: Mi,
    layout: "wide",
    badge: (c) => c?.relationship?.promises ? c.relationship.promises : null,
    Component: fw
  },
  {
    id: "wardrobe",
    title: "衣柜与素材",
    subtitle: "服饰穿搭、人物人设卡、场景与道具共享参考库",
    group: "studio",
    icon: yd,
    layout: "wide",
    enabled: (c) => c?.builtins?.wardrobe === !0,
    Component: Ej
  },
  {
    id: "imggen",
    title: "生图工坊",
    subtitle: "云端多协议生图、关键词填词、历史相册与可选 QQ 发送",
    group: "studio",
    icon: Uy,
    layout: "wide",
    enabled: (c) => c?.builtins?.imggen === !0,
    Component: Cj
  }
], Rj = [
  { id: "daily", label: "日常" },
  { id: "memory", label: "记忆与心绪" },
  { id: "studio", label: "工坊" },
  { id: "extensions", label: "扩展" }
], zy = "cw.activeModule", _y = "cw.sidebarCollapsed", Ty = {
  system: "跟随系统",
  light: "浅色手账",
  dark: "深色夜读"
};
function Uj({ ctx: c }) {
  const { mode: r, resolved: d, cycleMode: u } = Xy(c.memo), [p, y] = f.useState(null), [U, M] = f.useState(!0), [j, b] = f.useState(""), [N, v] = f.useState("猫猫"), [S, H] = f.useState(!1), [A, x] = f.useState(() => Date.now()), [g, w] = f.useState(!1), [Q, G] = f.useState("猫猫"), [O, P] = f.useState(!1), [ae, _] = f.useState(() => {
    try {
      return !!c.memo?.get(_y, !1);
    } catch {
      return !1;
    }
  }), [ee, ge] = f.useState(() => {
    try {
      const q = c.memo?.get(zy, "now");
      if (q && td.some((Z) => Z.id === q)) return q;
    } catch {
    }
    return td[0]?.id ?? "now";
  }), [xe, ze] = f.useState(void 0), [ne, le] = f.useState(void 0);
  f.useEffect(() => {
    let q = !0;
    return (async () => {
      try {
        const ke = await fetch("/api/status", { signal: c.signal });
        if (!ke.ok) return;
        const Be = await ke.json(), Oe = String(Be?.displayName || "").trim();
        q && Oe && v(Oe);
      } catch {
      }
    })(), () => {
      q = !1;
    };
  }, [c.signal]), f.useEffect(() => {
    if (!S || g) return;
    const q = window.setTimeout(() => {
      w(!0), H(!1), x(Date.now());
    }, 2500);
    return () => window.clearTimeout(q);
  }, [S, g]);
  const J = f.useMemo(() => {
    const q = (p?.customName ?? "").trim();
    if (q) return q;
    const Z = (p?.name ?? "").trim();
    return Z || Dy(N);
  }, [p, N]);
  f.useEffect(() => {
    O || G(J);
  }, [J, O]);
  const Y = f.useCallback(async () => {
    M(!0), b("");
    try {
      const q = await c.invoke("dashboard");
      if (c.signal.aborted) return;
      y(q);
    } catch (q) {
      c.signal.aborted || b(qe(q));
    } finally {
      c.signal.aborted || M(!1);
    }
  }, [c]);
  f.useEffect(() => {
    Y();
  }, [Y]);
  const h = f.useMemo(
    () => td.filter((q) => q.enabled ? q.enabled(p) : !0),
    [p]
  ), $ = f.useMemo(() => Rj.map((q) => ({
    ...q,
    items: h.filter((Z) => Z.group === q.id)
  })).filter((q) => q.items.length > 0), [h]), R = f.useMemo(
    () => h.find((q) => q.id === ee) ?? h[0],
    [h, ee]
  ), ce = f.useCallback(
    (q, Z) => {
      if (h.some((ke) => ke.id === q)) {
        ge(q), ze(Z?.subTab), le(Z?.date);
        try {
          c.memo?.set(zy, q);
        } catch {
        }
      }
    },
    [c.memo, h]
  ), W = () => {
    _((q) => {
      const Z = !q;
      try {
        c.memo?.set(_y, Z);
      } catch {
      }
      return Z;
    });
  }, je = async () => {
    P(!1);
    const q = Q.trim(), Z = (p?.customName ?? "").trim();
    if (q === Z || q === J && !Z) {
      G(J);
      return;
    }
    try {
      const ke = await c.invoke("rename", [q]);
      if (c.signal.aborted) return;
      const Be = (ke?.customName ?? q).trim(), Oe = Be || (ke?.name || "").trim() || N;
      y((oe) => oe && { ...oe, name: ke?.name || "", customName: Be }), G(Oe), c.ui?.toast(Be ? `称呼已更新为「${Oe}」` : `已恢复跟随桌宠名称「${Oe}」`, "ok");
    } catch (ke) {
      G(J), c.ui?.toast(`改名失败：${qe(ke)}`, "bad");
    }
  }, Ce = (q) => {
    q.key === "Enter" ? (q.preventDefault(), q.currentTarget.blur()) : q.key === "Escape" && (G(J), P(!1), q.currentTarget.blur());
  }, Se = r === "system" ? Gy : r === "dark" ? Qy : kn, z = R?.Component, ie = `layout-${R?.layout ?? "wide"}`;
  return /* @__PURE__ */ l.jsx("div", { className: "cw-root", "data-theme": d, children: /* @__PURE__ */ l.jsxs("div", { className: `cw-shell${ae ? " is-collapsed" : ""}`, children: [
    /* @__PURE__ */ l.jsxs("aside", { className: "cw-sidebar", "aria-label": "工作台导航", children: [
      /* @__PURE__ */ l.jsxs("div", { className: "cw-brand-card", children: [
        /* @__PURE__ */ l.jsx("div", { className: "cw-brand-mark", title: J, children: S ? /* @__PURE__ */ l.jsx(ja, { size: 19, strokeWidth: 2 }) : /* @__PURE__ */ l.jsx(
          "img",
          {
            src: `/api/avatar?v=${A}`,
            alt: J,
            className: "cw-brand-avatar",
            onLoad: () => H(!1),
            onError: () => H(!0)
          }
        ) }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-brand-meta", children: [
          /* @__PURE__ */ l.jsx(
            "input",
            {
              type: "text",
              className: "cw-brand-name-input",
              maxLength: 20,
              value: Q,
              placeholder: N,
              "aria-label": "角色称呼",
              title: "点击修改称呼，回车保存；留空回车恢复跟随桌宠名称",
              onFocus: () => P(!0),
              onChange: (q) => G(q.target.value),
              onBlur: () => void je(),
              onKeyDown: Ce
            }
          ),
          /* @__PURE__ */ l.jsx("div", { className: "cw-brand-sub", children: p ? `${p.now.date} · ${p.now.weekday}` : "朝暮温 · 夕拾温" })
        ] })
      ] }),
      /* @__PURE__ */ l.jsx("nav", { className: "cw-nav", children: $.map((q) => /* @__PURE__ */ l.jsxs("div", { children: [
        /* @__PURE__ */ l.jsx("div", { className: "cw-nav-group-label", children: q.label }),
        /* @__PURE__ */ l.jsx("div", { className: "cw-nav-list", children: q.items.map((Z) => {
          const ke = Z.icon, Be = Z.badge ? Z.badge(p) : null, Oe = R?.id === Z.id;
          return /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: `cw-nav-item${Oe ? " is-active" : ""}`,
              title: ae ? Z.title : void 0,
              "aria-current": Oe ? "page" : void 0,
              onClick: () => ce(Z.id),
              children: [
                /* @__PURE__ */ l.jsx("span", { className: "cw-nav-icon", children: /* @__PURE__ */ l.jsx(ke, { size: 16, strokeWidth: 1.9 }) }),
                /* @__PURE__ */ l.jsx("span", { className: "cw-nav-title", children: Z.title }),
                Be != null && /* @__PURE__ */ l.jsx("span", { className: "cw-nav-badge", children: Be })
              ]
            },
            Z.id
          );
        }) })
      ] }, q.id)) }),
      /* @__PURE__ */ l.jsxs("div", { className: "cw-sidebar-foot", children: [
        /* @__PURE__ */ l.jsx("span", { className: "cw-sidebar-foot-label", style: { fontSize: 11.5, color: "var(--cw-ink-3)" }, children: "朝暮温工作台" }),
        /* @__PURE__ */ l.jsx(
          "button",
          {
            type: "button",
            className: "cw-icon-btn",
            title: ae ? "展开侧边栏" : "收起侧边栏",
            onClick: W,
            children: ae ? /* @__PURE__ */ l.jsx(h0, { size: 15 }) : /* @__PURE__ */ l.jsx(f0, { size: 15 })
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ l.jsxs("div", { className: "cw-main", children: [
      /* @__PURE__ */ l.jsxs("header", { className: "cw-topbar", children: [
        /* @__PURE__ */ l.jsxs("div", { className: "cw-topbar-left", children: [
          /* @__PURE__ */ l.jsx("h2", { className: "cw-page-title", children: R?.title || "工作台" }),
          R?.subtitle && /* @__PURE__ */ l.jsx("span", { className: "cw-page-subtitle", children: R.subtitle })
        ] }),
        /* @__PURE__ */ l.jsxs("div", { className: "cw-topbar-right", children: [
          p && /* @__PURE__ */ l.jsxs("div", { className: "cw-live-pill", children: [
            /* @__PURE__ */ l.jsx("span", { className: `cw-live-dot${p.now.sleeping ? " is-sleeping" : ""}` }),
            /* @__PURE__ */ l.jsxs("span", { children: [
              p.now.time,
              " · ",
              p.now.sleeping ? "休息中" : p.now.activity || "安静待着"
            ] })
          ] }),
          /* @__PURE__ */ l.jsxs(
            "button",
            {
              type: "button",
              className: "cw-icon-btn",
              title: `主题：${Ty[r]}（点击切换）`,
              onClick: u,
              children: [
                /* @__PURE__ */ l.jsx(Se, { size: 14 }),
                /* @__PURE__ */ l.jsx("span", { children: Ty[r] })
              ]
            }
          ),
          /* @__PURE__ */ l.jsx(
            "button",
            {
              type: "button",
              className: "cw-icon-btn",
              title: "刷新状态数据",
              disabled: U,
              onClick: () => {
                H(!1), w(!1), x(Date.now()), Y();
              },
              children: /* @__PURE__ */ l.jsx(Oa, { size: 14 })
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ l.jsx("main", { className: `cw-content${R?.layout === "canvas" ? " is-canvas" : ""}`, children: /* @__PURE__ */ l.jsx("div", { className: `cw-content-inner ${ie}`, children: z && R && /* @__PURE__ */ l.jsx(rw, { moduleName: R.title, children: /* @__PURE__ */ l.jsx(
        z,
        {
          ctx: c,
          dashboard: p,
          loadingDashboard: U,
          dashboardError: j,
          refreshDashboard: Y,
          navigate: ce,
          initialSubTab: xe,
          initialDate: ne,
          petDisplayName: J,
          resolvedTheme: d
        }
      ) }) }) })
    ] })
  ] }) });
}
function My(c, r) {
  const d = c.root.ownerDocument.createElement("div");
  d.className = "cw-mount-host", c.root.replaceChildren(d);
  const u = Kx.createRoot(d);
  u.render(
    f.createElement(
      Zx.Provider,
      { value: c },
      f.createElement(r, { ctx: c })
    )
  );
  let p = !1;
  const y = () => {
    p || (p = !0, u.unmount());
  };
  return c.own({ dispose: y }), { dispose: y };
}
const qj = {
  panels: {
    life: {
      mount: (c) => My(c, Uj)
    },
    settings: {
      mount: (c) => My(c, ow)
    }
  }
};
export {
  qj as default
};
