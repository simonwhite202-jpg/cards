// Doable: one task per card. Each day Doable opens on the first screen: pick today's tasks from the To do pile, one card at
// a time (Today, or Not today: back to the pile, or held until a date, when it comes back to the pile). Then the Today
// screen: today's cards to tick off, the To do and Done piles, and a writing box. Done history shows what was completed,
// day by day, with a search.
'use strict';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const NAMES = { todo: 'To-Do’s', today: 'To-Day’s', done: 'Ta-Dah’s' };
// Speaking to-do's in uses the browser's speech recognition. An iPhone or iPad doesn't run it reliably in a home-screen app
// (it can freeze or crash the app there), so there the speech popup asks for the keyboard's own dictation key instead,
// which works everywhere. (An iPad says it's a Mac, but one with a touch screen.)
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const HOME_SCREEN_APP = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const SR = IOS && HOME_SCREEN_APP ? null : (window.SpeechRecognition || window.webkitSpeechRecognition);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const mouse = matchMedia('(pointer: fine)');   // a mouse or trackpad, not a finger

const cards = new Map();                     // every card we know about, by id: all those not done yet, and the done ones loaded so far
const state = { email: null, doneCount: 0, doneToday: 0, loadedOn: null, sortedOn: null, hasPassword: true };
let view = null;                             // the screen showing: 'pick' (the first screen), 'home' (Today), 'done' (Done history) or 'signin'
let home = null;                             // the parts of the Today screen that change, while it's showing
let doneView = null;                         // Done history's refresh, while it's showing

// ------------------------------------------------------------------ helpers
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;            // only ever our own icons
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}
const ICON = {
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg>',
  clipboard: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="4.5" width="13" height="16" rx="2.5"/><path d="M9 4.5V3.5h6v1"/><path d="m9.2 12.8 2 2 3.8-4.2"/></svg>',
  topile: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v10.5M7.5 9.5 12 14l4.5-4.5"/><path d="M4 13.5v3.5a2.5 2.5 0 0 0 2.5 2.5h11a2.5 2.5 0 0 0 2.5-2.5v-3.5"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r=".9" fill="currentColor"/><circle cx="4.8" cy="12" r=".9" fill="currentColor"/><circle cx="4.8" cy="17.5" r=".9" fill="currentColor"/></svg>',
  bin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.5h5V7"/><path d="M6.5 7l1 12.5h9l1-12.5M10.5 11v5M13.5 11v5"/></svg>',
  cards: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="17" width="20" height="20" rx="3" transform="rotate(-8 19 27)"/><rect x="17" y="19" width="20" height="20" rx="3" transform="rotate(6 27 29)"/><path d="M24 6v5M15 8.5l2.5 4M33 8.5l-2.5 4"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  notes: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9"/></svg>',
};
// the logo: a forest tick box, and "doable" (always lowercase)
// the logo: the tick box, doable and the strapline, as drawn (inlined so its colours follow the light or dark theme)
const LOGO = '<svg viewBox="2 10 274 78" role="img" aria-label="doable: to-do, to-day, ta-dah!"><path d="M20.451 12.734 L57.74 12.734 C66.826 12.734 74.191 20.099 74.191 29.185 L74.191 66.474 C74.191 75.56 66.826 82.925 57.74 82.925 L20.451 82.925 C11.365 82.925 4 75.56 4 66.474 L4 29.185 C4 20.099 11.365 12.734 20.451 12.734 Z" class="lg-box"/><polyline points="20.451,47.83 33.612,60.991 57.74,33.572" class="lg-tick"/><g class="lg-word"><path d="M103.887 59.495 C99.865 59.495 96.64 57.975 94.214 54.937 C91.787 51.898 90.574 47.734 90.574 42.443 C90.574 38.902 91.219 35.852 92.509 33.294 C93.799 30.737 95.482 28.78 97.559 27.425 C99.635 26.069 101.811 25.392 104.084 25.392 C105.877 25.392 107.385 25.698 108.609 26.31 C109.834 26.922 110.992 27.753 112.085 28.802 L111.692 23.818 L111.692 12.734 L121.333 12.734 L121.333 58.708 L113.463 58.708 L112.807 55.494 L112.544 55.494 C111.408 56.631 110.074 57.582 108.544 58.347 C107.014 59.112 105.461 59.495 103.887 59.495 Z M106.38 51.625 C107.429 51.625 108.38 51.406 109.232 50.969 C110.085 50.532 110.905 49.767 111.692 48.674 L111.692 35.36 C110.861 34.573 109.976 34.027 109.036 33.721 C108.096 33.415 107.188 33.262 106.314 33.262 C104.784 33.262 103.428 33.994 102.248 35.459 C101.067 36.923 100.477 39.208 100.477 42.312 C100.477 45.504 100.991 47.854 102.018 49.362 C103.046 50.871 104.499 51.625 106.38 51.625 Z" class="lg-ink"/> <path d="M141.84 59.495 C139.086 59.495 136.495 58.828 134.069 57.495 C131.642 56.161 129.685 54.215 128.199 51.658 C126.712 49.1 125.969 46.028 125.969 42.443 C125.969 38.814 126.712 35.732 128.199 33.196 C129.685 30.66 131.642 28.725 134.069 27.392 C136.495 26.058 139.086 25.392 141.84 25.392 C144.595 25.392 147.174 26.058 149.579 27.392 C151.984 28.725 153.929 30.66 155.416 33.196 C156.902 35.732 157.646 38.814 157.646 42.443 C157.646 46.028 156.902 49.1 155.416 51.658 C153.929 54.215 151.984 56.161 149.579 57.495 C147.174 58.828 144.595 59.495 141.84 59.495 Z M141.84 51.69 C143.808 51.69 145.294 50.849 146.3 49.165 C147.305 47.482 147.808 45.241 147.808 42.443 C147.808 39.601 147.305 37.35 146.3 35.688 C145.294 34.027 143.808 33.196 141.84 33.196 C139.829 33.196 138.331 34.027 137.348 35.688 C136.364 37.35 135.872 39.601 135.872 42.443 C135.872 45.241 136.364 47.482 137.348 49.165 C138.331 50.849 139.829 51.69 141.84 51.69 Z" class="lg-ink"/> <path d="M169.759 59.495 C166.786 59.495 164.425 58.544 162.676 56.642 C160.927 54.74 160.052 52.412 160.052 49.657 C160.052 46.16 161.495 43.46 164.381 41.558 C167.267 39.656 171.923 38.377 178.35 37.721 C178.263 36.322 177.825 35.207 177.038 34.376 C176.251 33.546 174.984 33.13 173.235 33.13 C171.879 33.13 170.502 33.371 169.103 33.852 C167.704 34.333 166.195 35.032 164.578 35.95 L161.167 29.654 C163.222 28.387 165.419 27.359 167.758 26.572 C170.098 25.785 172.535 25.392 175.071 25.392 C179.225 25.392 182.416 26.594 184.646 28.999 C186.876 31.403 187.991 35.12 187.991 40.148 L187.991 58.708 L180.121 58.708 L179.465 55.363 L179.203 55.363 C177.804 56.587 176.339 57.582 174.809 58.347 C173.278 59.112 171.595 59.495 169.759 59.495 Z M172.972 51.953 C174.065 51.953 175.027 51.712 175.858 51.231 C176.689 50.75 177.519 50.095 178.35 49.264 L178.35 43.755 C174.94 44.192 172.579 44.848 171.267 45.722 C169.955 46.597 169.3 47.668 169.3 48.936 C169.3 49.942 169.639 50.696 170.316 51.199 C170.994 51.701 171.879 51.953 172.972 51.953 Z" class="lg-ink"/> <path d="M211.187 59.495 C209.745 59.495 208.291 59.134 206.826 58.413 C205.361 57.691 203.995 56.631 202.727 55.232 L202.465 55.232 L201.678 58.708 L194.136 58.708 L194.136 12.734 L203.777 12.734 L203.777 24.014 L203.514 28.999 C204.782 27.862 206.159 26.976 207.646 26.343 C209.132 25.709 210.619 25.392 212.106 25.392 C214.729 25.392 217.002 26.069 218.926 27.425 C220.85 28.78 222.326 30.693 223.353 33.163 C224.381 35.633 224.894 38.53 224.894 41.853 C224.894 45.569 224.238 48.75 222.927 51.395 C221.615 54.04 219.921 56.052 217.844 57.429 C215.767 58.806 213.548 59.495 211.187 59.495 Z M208.958 51.625 C210.619 51.625 212.04 50.86 213.221 49.329 C214.401 47.799 214.991 45.373 214.991 42.05 C214.991 36.191 213.111 33.262 209.351 33.262 C207.427 33.262 205.569 34.245 203.777 36.213 L203.777 49.526 C204.651 50.313 205.525 50.86 206.4 51.166 C207.274 51.472 208.127 51.625 208.958 51.625 Z" class="lg-ink"/> <path d="M238.581 59.429 C235.258 59.429 232.952 58.445 231.662 56.478 C230.373 54.51 229.728 51.865 229.728 48.542 L229.728 12.734 L239.368 12.734 L239.368 48.936 C239.368 49.985 239.554 50.707 239.926 51.1 C240.297 51.494 240.702 51.69 241.139 51.69 C241.314 51.69 241.478 51.679 241.631 51.658 C241.784 51.636 241.992 51.603 242.254 51.559 L243.434 58.642 C242.91 58.861 242.243 59.047 241.434 59.2 C240.625 59.353 239.674 59.429 238.581 59.429 Z" class="lg-ink"/> <path d="M260.138 32.802 C258.87 32.802 257.635 33.229 256.433 34.081 C255.231 34.934 254.411 36.475 253.974 38.705 L265.516 38.705 C265.516 37 265.101 35.59 264.27 34.475 C263.439 33.36 262.062 32.802 260.138 32.802 Z M261.056 59.495 C257.952 59.495 255.154 58.828 252.662 57.495 C250.17 56.161 248.202 54.215 246.759 51.658 C245.317 49.1 244.595 46.028 244.595 42.443 C244.595 38.902 245.327 35.863 246.792 33.327 C248.257 30.791 250.17 28.835 252.531 27.457 C254.892 26.08 257.362 25.392 259.942 25.392 C263.046 25.392 265.625 26.08 267.68 27.457 C269.735 28.835 271.266 30.693 272.271 33.032 C273.277 35.371 273.78 38.027 273.78 41 C273.78 41.831 273.736 42.651 273.648 43.46 C273.561 44.269 273.474 44.913 273.386 45.394 L253.974 45.394 C254.498 47.93 255.569 49.679 257.187 50.641 C258.805 51.603 260.532 52.084 262.368 52.084 C264.773 52.084 267.134 51.384 269.451 49.985 L272.599 55.888 C270.981 57.025 269.134 57.91 267.057 58.544 C264.981 59.178 262.98 59.495 261.056 59.495 Z" class="lg-ink"/></g><g class="lg-tag"><path d="M99.054 82.492 C97.874 82.492 97.03 82.149 96.523 81.465 C96.016 80.781 95.763 79.883 95.763 78.772 L95.763 74.898 L94.454 74.898 L94.454 72.787 L95.917 72.67 L96.244 69.726 L98.592 69.726 L98.592 72.67 L100.882 72.67 L100.882 74.898 L98.592 74.898 L98.592 78.734 C98.592 79.276 98.704 79.667 98.929 79.906 C99.153 80.145 99.452 80.264 99.824 80.264 C99.978 80.264 100.135 80.251 100.295 80.225 C100.456 80.199 100.6 80.161 100.728 80.109 L101.19 82.104 C100.946 82.208 100.642 82.298 100.276 82.375 C99.91 82.453 99.503 82.492 99.054 82.492 Z" class="lg-tagline"/> <path d="M106.502 82.511 C105.693 82.511 104.933 82.314 104.221 81.92 C103.509 81.526 102.935 80.952 102.499 80.196 C102.063 79.441 101.844 78.534 101.844 77.475 C101.844 76.403 102.063 75.492 102.499 74.743 C102.935 73.994 103.509 73.423 104.221 73.029 C104.933 72.635 105.693 72.438 106.502 72.438 C107.31 72.438 108.067 72.635 108.773 73.029 C109.478 73.423 110.049 73.994 110.485 74.743 C110.922 75.492 111.14 76.403 111.14 77.475 C111.14 78.534 110.922 79.441 110.485 80.196 C110.049 80.952 109.478 81.526 108.773 81.92 C108.067 82.314 107.31 82.511 106.502 82.511 Z M106.502 80.206 C107.079 80.206 107.515 79.957 107.81 79.46 C108.105 78.963 108.253 78.301 108.253 77.475 C108.253 76.635 108.105 75.97 107.81 75.479 C107.515 74.989 107.079 74.743 106.502 74.743 C105.912 74.743 105.472 74.989 105.183 75.479 C104.895 75.97 104.75 76.635 104.75 77.475 C104.75 78.301 104.895 78.963 105.183 79.46 C105.472 79.957 105.912 80.206 106.502 80.206 Z" class="lg-tagline"/> <rect x="112.66" y="76.37" width="4.734" height="2.015" class="lg-tagline"/> <path d="M122.879 82.511 C121.699 82.511 120.753 82.062 120.041 81.165 C119.329 80.267 118.973 79.037 118.973 77.475 C118.973 76.429 119.162 75.528 119.54 74.772 C119.919 74.017 120.413 73.439 121.022 73.039 C121.632 72.638 122.27 72.438 122.937 72.438 C123.463 72.438 123.906 72.528 124.265 72.709 C124.624 72.89 124.964 73.135 125.285 73.445 L125.169 71.973 L125.169 68.699 L127.998 68.699 L127.998 82.279 L125.689 82.279 L125.497 81.329 L125.42 81.329 C125.086 81.665 124.695 81.946 124.246 82.172 C123.797 82.398 123.341 82.511 122.879 82.511 Z M123.611 80.187 C123.918 80.187 124.198 80.122 124.448 79.993 C124.698 79.864 124.938 79.638 125.169 79.315 L125.169 75.382 C124.926 75.15 124.666 74.989 124.39 74.898 C124.114 74.808 123.848 74.763 123.591 74.763 C123.142 74.763 122.745 74.979 122.398 75.412 C122.052 75.844 121.879 76.519 121.879 77.436 C121.879 78.379 122.029 79.073 122.331 79.518 C122.632 79.964 123.059 80.187 123.611 80.187 Z" class="lg-tagline"/> <path d="M134.599 82.511 C133.791 82.511 133.031 82.314 132.319 81.92 C131.607 81.526 131.033 80.952 130.597 80.196 C130.16 79.441 129.942 78.534 129.942 77.475 C129.942 76.403 130.16 75.492 130.597 74.743 C131.033 73.994 131.607 73.423 132.319 73.029 C133.031 72.635 133.791 72.438 134.599 72.438 C135.408 72.438 136.165 72.635 136.87 73.029 C137.576 73.423 138.147 73.994 138.583 74.743 C139.019 75.492 139.238 76.403 139.238 77.475 C139.238 78.534 139.019 79.441 138.583 80.196 C138.147 80.952 137.576 81.526 136.87 81.92 C136.165 82.314 135.408 82.511 134.599 82.511 Z M134.599 80.206 C135.177 80.206 135.613 79.957 135.908 79.46 C136.203 78.963 136.351 78.301 136.351 77.475 C136.351 76.635 136.203 75.97 135.908 75.479 C135.613 74.989 135.177 74.743 134.599 74.743 C134.009 74.743 133.57 74.989 133.281 75.479 C132.993 75.97 132.848 76.635 132.848 77.475 C132.848 78.301 132.993 78.963 133.281 79.46 C133.57 79.957 134.009 80.206 134.599 80.206 Z" class="lg-tagline"/> <path d="M141.201 86.037 L140.623 84.526 C141.342 84.267 141.887 83.928 142.259 83.509 C142.631 83.089 142.811 82.64 142.798 82.162 C142.772 82.162 142.747 82.162 142.721 82.162 C142.695 82.162 142.67 82.162 142.644 82.162 C142.195 82.162 141.797 82.024 141.451 81.746 C141.104 81.468 140.931 81.071 140.931 80.555 C140.931 80.064 141.104 79.67 141.451 79.373 C141.797 79.076 142.214 78.927 142.702 78.927 C143.343 78.927 143.831 79.166 144.164 79.644 C144.498 80.122 144.665 80.781 144.665 81.62 C144.665 82.679 144.37 83.596 143.779 84.371 C143.189 85.146 142.33 85.701 141.201 86.037 Z" class="lg-tagline"/> <path d="M154.287 82.492 C153.107 82.492 152.263 82.149 151.756 81.465 C151.25 80.781 150.996 79.883 150.996 78.772 L150.996 74.898 L149.688 74.898 L149.688 72.787 L151.15 72.67 L151.477 69.726 L153.825 69.726 L153.825 72.67 L156.115 72.67 L156.115 74.898 L153.825 74.898 L153.825 78.734 C153.825 79.276 153.938 79.667 154.162 79.906 C154.387 80.145 154.685 80.264 155.057 80.264 C155.211 80.264 155.368 80.251 155.528 80.225 C155.689 80.199 155.833 80.161 155.961 80.109 L156.423 82.104 C156.18 82.208 155.875 82.298 155.509 82.375 C155.144 82.453 154.736 82.492 154.287 82.492 Z" class="lg-tagline"/> <path d="M161.735 82.511 C160.927 82.511 160.167 82.314 159.454 81.92 C158.742 81.526 158.168 80.952 157.732 80.196 C157.296 79.441 157.078 78.534 157.078 77.475 C157.078 76.403 157.296 75.492 157.732 74.743 C158.168 73.994 158.742 73.423 159.454 73.029 C160.167 72.635 160.927 72.438 161.735 72.438 C162.543 72.438 163.3 72.635 164.006 73.029 C164.712 73.423 165.283 73.994 165.719 74.743 C166.155 75.492 166.373 76.403 166.373 77.475 C166.373 78.534 166.155 79.441 165.719 80.196 C165.283 80.952 164.712 81.526 164.006 81.92 C163.3 82.314 162.543 82.511 161.735 82.511 Z M161.735 80.206 C162.312 80.206 162.749 79.957 163.044 79.46 C163.339 78.963 163.486 78.301 163.486 77.475 C163.486 76.635 163.339 75.97 163.044 75.479 C162.749 74.989 162.312 74.743 161.735 74.743 C161.145 74.743 160.705 74.989 160.417 75.479 C160.128 75.97 159.984 76.635 159.984 77.475 C159.984 78.301 160.128 78.963 160.417 79.46 C160.705 79.957 161.145 80.206 161.735 80.206 Z" class="lg-tagline"/> <rect x="167.893" y="76.37" width="4.735" height="2.015" class="lg-tagline"/> <path d="M178.113 82.511 C176.932 82.511 175.986 82.062 175.274 81.165 C174.562 80.267 174.206 79.037 174.206 77.475 C174.206 76.429 174.395 75.528 174.774 74.772 C175.152 74.017 175.646 73.439 176.255 73.039 C176.865 72.638 177.503 72.438 178.17 72.438 C178.696 72.438 179.139 72.528 179.498 72.709 C179.857 72.89 180.197 73.135 180.518 73.445 L180.403 71.973 L180.403 68.699 L183.232 68.699 L183.232 82.279 L180.922 82.279 L180.73 81.329 L180.653 81.329 C180.319 81.665 179.928 81.946 179.479 82.172 C179.03 82.398 178.574 82.511 178.113 82.511 Z M178.844 80.187 C179.152 80.187 179.431 80.122 179.681 79.993 C179.931 79.864 180.172 79.638 180.403 79.315 L180.403 75.382 C180.159 75.15 179.899 74.989 179.623 74.898 C179.347 74.808 179.081 74.763 178.825 74.763 C178.376 74.763 177.978 74.979 177.631 75.412 C177.285 75.844 177.112 76.519 177.112 77.436 C177.112 78.379 177.263 79.073 177.564 79.518 C177.866 79.964 178.292 80.187 178.844 80.187 Z" class="lg-tagline"/> <path d="M188.139 82.511 C187.267 82.511 186.574 82.23 186.061 81.668 C185.548 81.107 185.291 80.419 185.291 79.605 C185.291 78.572 185.714 77.775 186.561 77.213 C187.408 76.651 188.774 76.274 190.66 76.08 C190.635 75.667 190.506 75.337 190.275 75.092 C190.044 74.847 189.672 74.724 189.159 74.724 C188.761 74.724 188.357 74.795 187.947 74.937 C187.536 75.079 187.094 75.286 186.619 75.557 L185.618 73.697 C186.221 73.323 186.866 73.019 187.552 72.787 C188.239 72.554 188.954 72.438 189.698 72.438 C190.917 72.438 191.853 72.793 192.508 73.503 C193.162 74.214 193.489 75.311 193.489 76.797 L193.489 82.279 L191.18 82.279 L190.987 81.291 L190.91 81.291 C190.5 81.652 190.07 81.946 189.621 82.172 C189.172 82.398 188.678 82.511 188.139 82.511 Z M189.082 80.283 C189.403 80.283 189.685 80.212 189.929 80.07 C190.173 79.928 190.417 79.735 190.66 79.489 L190.66 77.862 C189.66 77.991 188.967 78.185 188.582 78.443 C188.197 78.701 188.004 79.018 188.004 79.392 C188.004 79.689 188.104 79.912 188.303 80.061 C188.502 80.209 188.761 80.283 189.082 80.283 Z" class="lg-tagline"/> <path d="M196.934 86.037 C196.652 86.037 196.405 86.017 196.193 85.979 C195.982 85.94 195.779 85.882 195.587 85.804 L196.087 83.712 C196.229 83.751 196.347 83.773 196.443 83.78 C196.54 83.786 196.633 83.79 196.722 83.79 C197.197 83.79 197.563 83.673 197.819 83.441 C198.076 83.208 198.269 82.905 198.397 82.53 L198.532 82.027 L194.856 72.67 L197.704 72.67 L199.07 76.797 C199.212 77.236 199.34 77.681 199.455 78.133 C199.571 78.585 199.693 79.05 199.821 79.528 L199.898 79.528 C200.001 79.076 200.106 78.621 200.215 78.162 C200.325 77.704 200.437 77.249 200.552 76.797 L201.707 72.67 L204.42 72.67 L201.11 82.375 C200.815 83.176 200.488 83.851 200.129 84.4 C199.77 84.949 199.337 85.359 198.83 85.63 C198.323 85.901 197.691 86.037 196.934 86.037 Z" class="lg-tagline"/> <path d="M204.959 86.037 L204.382 84.526 C205.1 84.267 205.646 83.928 206.018 83.509 C206.39 83.089 206.57 82.64 206.557 82.162 C206.531 82.162 206.505 82.162 206.48 82.162 C206.454 82.162 206.428 82.162 206.403 82.162 C205.954 82.162 205.556 82.024 205.21 81.746 C204.863 81.468 204.69 81.071 204.69 80.555 C204.69 80.064 204.863 79.67 205.21 79.373 C205.556 79.076 205.973 78.927 206.46 78.927 C207.102 78.927 207.59 79.166 207.923 79.644 C208.257 80.122 208.423 80.781 208.423 81.62 C208.423 82.679 208.128 83.596 207.538 84.371 C206.948 85.146 206.088 85.701 204.959 86.037 Z" class="lg-tagline"/> <path d="M218.046 82.492 C216.866 82.492 216.022 82.149 215.515 81.465 C215.008 80.781 214.755 79.883 214.755 78.772 L214.755 74.898 L213.446 74.898 L213.446 72.787 L214.909 72.67 L215.236 69.726 L217.584 69.726 L217.584 72.67 L219.874 72.67 L219.874 74.898 L217.584 74.898 L217.584 78.734 C217.584 79.276 217.696 79.667 217.921 79.906 C218.145 80.145 218.444 80.264 218.816 80.264 C218.97 80.264 219.127 80.251 219.287 80.225 C219.448 80.199 219.592 80.161 219.72 80.109 L220.182 82.104 C219.938 82.208 219.634 82.298 219.268 82.375 C218.902 82.453 218.495 82.492 218.046 82.492 Z" class="lg-tagline"/> <path d="M223.762 82.511 C222.889 82.511 222.197 82.23 221.683 81.668 C221.17 81.107 220.913 80.419 220.913 79.605 C220.913 78.572 221.337 77.775 222.184 77.213 C223.03 76.651 224.397 76.274 226.283 76.08 C226.257 75.667 226.129 75.337 225.898 75.092 C225.667 74.847 225.295 74.724 224.782 74.724 C224.384 74.724 223.98 74.795 223.569 74.937 C223.159 75.079 222.716 75.286 222.241 75.557 L221.241 73.697 C221.844 73.323 222.488 73.019 223.175 72.787 C223.861 72.554 224.576 72.438 225.321 72.438 C226.539 72.438 227.476 72.793 228.13 73.503 C228.785 74.214 229.112 75.311 229.112 76.797 L229.112 82.279 L226.802 82.279 L226.61 81.291 L226.533 81.291 C226.122 81.652 225.693 81.946 225.244 82.172 C224.795 82.398 224.301 82.511 223.762 82.511 Z M224.705 80.283 C225.026 80.283 225.308 80.212 225.552 80.07 C225.795 79.928 226.039 79.735 226.283 79.489 L226.283 77.862 C225.282 77.991 224.589 78.185 224.204 78.443 C223.82 78.701 223.627 79.018 223.627 79.392 C223.627 79.689 223.726 79.912 223.925 80.061 C224.124 80.209 224.384 80.283 224.705 80.283 Z" class="lg-tagline"/> <rect x="231.075" y="76.37" width="4.734" height="2.015" class="lg-tagline"/> <path d="M241.294 82.511 C240.114 82.511 239.167 82.062 238.455 81.165 C237.743 80.267 237.387 79.037 237.387 77.475 C237.387 76.429 237.576 75.528 237.955 74.772 C238.333 74.017 238.827 73.439 239.437 73.039 C240.046 72.638 240.685 72.438 241.352 72.438 C241.878 72.438 242.32 72.528 242.68 72.709 C243.039 72.89 243.379 73.135 243.7 73.445 L243.584 71.973 L243.584 68.699 L246.413 68.699 L246.413 82.279 L244.104 82.279 L243.911 81.329 L243.834 81.329 C243.501 81.665 243.109 81.946 242.66 82.172 C242.211 82.398 241.756 82.511 241.294 82.511 Z M242.025 80.187 C242.333 80.187 242.612 80.122 242.862 79.993 C243.113 79.864 243.353 79.638 243.584 79.315 L243.584 75.382 C243.34 75.15 243.081 74.989 242.805 74.898 C242.529 74.808 242.263 74.763 242.006 74.763 C241.557 74.763 241.159 74.979 240.813 75.412 C240.466 75.844 240.293 76.519 240.293 77.436 C240.293 78.379 240.444 79.073 240.746 79.518 C241.047 79.964 241.474 80.187 242.025 80.187 Z" class="lg-tagline"/> <path d="M251.321 82.511 C250.448 82.511 249.755 82.23 249.242 81.668 C248.729 81.107 248.472 80.419 248.472 79.605 C248.472 78.572 248.896 77.775 249.743 77.213 C250.589 76.651 251.956 76.274 253.842 76.08 C253.816 75.667 253.688 75.337 253.457 75.092 C253.226 74.847 252.854 74.724 252.341 74.724 C251.943 74.724 251.539 74.795 251.128 74.937 C250.718 75.079 250.275 75.286 249.8 75.557 L248.8 73.697 C249.403 73.323 250.047 73.019 250.734 72.787 C251.42 72.554 252.135 72.438 252.88 72.438 C254.098 72.438 255.035 72.793 255.689 73.503 C256.344 74.214 256.671 75.311 256.671 76.797 L256.671 82.279 L254.361 82.279 L254.169 81.291 L254.092 81.291 C253.681 81.652 253.252 81.946 252.803 82.172 C252.353 82.398 251.86 82.511 251.321 82.511 Z M252.264 80.283 C252.584 80.283 252.867 80.212 253.11 80.07 C253.354 79.928 253.598 79.735 253.842 79.489 L253.842 77.862 C252.841 77.991 252.148 78.185 251.763 78.443 C251.378 78.701 251.186 79.018 251.186 79.392 C251.186 79.689 251.285 79.912 251.484 80.061 C251.683 80.209 251.943 80.283 252.264 80.283 Z" class="lg-tagline"/> <path d="M259.057 82.279 L259.057 68.699 L261.886 68.699 L261.886 72.031 L261.751 73.755 C262.111 73.432 262.531 73.132 263.012 72.855 C263.493 72.577 264.054 72.438 264.696 72.438 C265.735 72.438 266.489 72.783 266.957 73.474 C267.426 74.165 267.66 75.111 267.66 76.312 L267.66 82.279 L264.831 82.279 L264.831 76.68 C264.831 75.983 264.738 75.505 264.552 75.247 C264.366 74.989 264.067 74.859 263.657 74.859 C263.297 74.859 262.99 74.94 262.733 75.102 C262.476 75.263 262.194 75.492 261.886 75.789 L261.886 82.279 Z" class="lg-tagline"/> <path d="M271.143 77.804 L270.739 71.876 L270.643 69.3 L273.491 69.3 L273.395 71.876 L272.991 77.804 Z M272.067 82.511 C271.579 82.511 271.172 82.34 270.845 81.998 C270.518 81.656 270.354 81.233 270.354 80.729 C270.354 80.212 270.518 79.783 270.845 79.441 C271.172 79.099 271.579 78.927 272.067 78.927 C272.554 78.927 272.962 79.099 273.289 79.441 C273.616 79.783 273.78 80.212 273.78 80.729 C273.78 81.233 273.616 81.656 273.289 81.998 C272.962 82.34 272.554 82.511 272.067 82.511 Z" class="lg-tagline"/></g></svg>';
const logo = tag => h(tag, { class: 'logo', html: LOGO });
const wait = ms => new Promise(r => setTimeout(r, ms));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const tadahs = n => `${n} Ta-Dah${n === 1 ? '' : '’s'}`;   // 1 Ta-Dah, 2 Ta-Dah’s
const tidyText = t => t.replace(/\s+/g, ' ').trim();

const pad = n => String(n).padStart(2, '0');
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const addDays = (n, d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fromKey = key => { const [Y, M, D] = key.split('-').map(Number); return new Date(Y, M - 1, D); };
const near = key => ({ [dateKey(addDays(-1))]: 'Yesterday', [dateKey()]: 'Today', [dateKey(addDays(1))]: 'Tomorrow' })[key];
const thisYear = key => key.slice(0, 4) === String(new Date().getFullYear());
// 'Today', 'Tomorrow', or 'Thursday 4 December'
const dayName = key => near(key) || fromKey(key).toLocaleDateString(undefined,
  { weekday: 'long', day: 'numeric', month: 'long', year: thisYear(key) ? undefined : 'numeric' });
// mid-sentence: 'tomorrow', or 'Thursday 4 December'; with on: 'tomorrow', or 'on Thursday 4 December'
const dayWord = key => near(key) ? near(key).toLowerCase() : dayName(key);
// a card put away until a date
const seeYou = key => `See you ${dayWord(key)}! It’ll pop back into your To-Do’s then.`;
// the morning hello (or afternoon, or evening)
const hello = () => { const h = new Date().getHours(); return `${h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'}! Let’s make today doable.`; };
const onThe = key => near(key) ? dayWord(key) : `on ${dayName(key)}`;
// on a card: 'Tomorrow', or 'Thu 4 Dec'
const shortDay = key => near(key) || fromKey(key).toLocaleDateString(undefined,
  { weekday: 'short', day: 'numeric', month: 'short', year: thisYear(key) ? undefined : 'numeric' });
const onDay = (iso, lead) => `${lead} ${onThe(dateKey(new Date(iso)))}`;
const timeOf = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const longDate = () => new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });   // Friday 27 November
// a pile's name kept on one line (a heading shouldn't break at its hyphen)
const nb = t => h('span', { class: 'nb' }, t);

function pile(name) {
  const list = [...cards.values()].filter(c => c.pile === name);
  if (name === 'done') return list.sort((a, b) => b.done_at.localeCompare(a.done_at));
  if (name === 'later') return list.sort((a, b) => a.due_on.localeCompare(b.due_on) || a.pos - b.pos);
  return list.sort((a, b) => a.pos - b.pos);
}
// cards fetched for the calendar or a search join the ones we know, unless a change to one is still on its way to the server
function merge(list) {
  for (const c of list) { const known = cards.get(c.id); if (!known?.pending) cards.set(c.id, Object.assign(known || {}, c)); }
}
function edge(name, dir) {       // a position above the top (dir -1) or below the bottom (dir 1) of a pile
  const ps = pile(name).map(c => c.pos);
  return ps.length ? (dir < 0 ? Math.min(...ps) - 1 : Math.max(...ps) + 1) : 0;
}

// ------------------------------------------------------------------ talking to the server
async function api(method, url, body) {
  const opts = { method, headers: {} };
  if (method !== 'GET') { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body || {}); }
  let r;
  try { r = await fetch(url, opts); } catch { throw new Error('Can’t reach Doable just now. Check your connection.'); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/api/login')) { showSignIn(); throw Object.assign(new Error('Signed out'), { quiet: true }); }
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { code: data.code });
  return data;
}

async function load() {
  const data = await api('GET', `/api/state?date=${dateKey()}&since=${encodeURIComponent(startOfToday())}`);
  state.email = data.email;
  for (const [id, c] of cards) if (c.pile !== 'done') cards.delete(id);
  for (const c of data.cards) cards.set(c.id, c);
  state.doneCount = data.doneCount;
  state.doneToday = data.doneToday;
  state.loadedOn = dateKey();
  state.sortedOn = data.sortedOn;
  state.hasPassword = data.hasPassword;
  route();
}

// Doable always opens on the welcome screen, and a new day starts there too. Once open, it stays on whichever screen
// you're on.
function route() {
  if (document.querySelector('dialog[open]')) return paint();          // don't pull the screen from under an open popup
  if (state.sortedOn !== dateKey()) { if (view !== 'home') showHome(); }   // a new day: Today
  else if (view === 'pick' || view === 'done' || (view === 'home' && home)) paint();   // already on a screen: stay there
  else showHome();                                                       // opening Doable, or signing in: Today first
}
function markSorted() {
  const today = dateKey();
  if (state.sortedOn === today) return;
  state.sortedOn = today;
  api('POST', '/api/sorted', { date: today }).catch(e => { if (!e.quiet) toast(e.message); });
}
const reload = () => load().catch(e => { if (!e.quiet) toast(e.message); });
const failed = e => { if (!e.quiet) toast(e.message); reload(); };

// Send a change to the server. The screen has already been updated; the server's copy settles any difference.
function save(c, body) {
  const seq = c.seq = (c.seq || 0) + 1;
  c.pending = (c.pending || 0) + 1;
  api('PATCH', `/api/cards/${c.id}`, { date: dateKey(), ...body }).then(({ card }) => {
    if (seq !== c.seq) return;                              // changed again since; that request will settle it
    const shift = card.pos !== c.pos || card.pile !== c.pile;
    Object.assign(c, card);
    if (shift) paint();
  }).catch(failed).finally(() => { c.pending--; });
}

// Move a card to another pile. A card whose date is still to come waits for it, rather than going in the pile.
function move(c, to, opts = {}) {
  if (to === 'today' || to === 'todo') backAtIt();
  const from = c.pile, midnight = startOfToday(), ahead = !!c.due_on && c.due_on > dateKey();
  if (to === 'todo' && ahead) to = 'later';
  if (to === 'later' && !ahead) to = 'todo';
  const wasDoneToday = from === 'done' && c.done_at >= midnight;
  if (to === 'todo') Object.assign(c, { pos: opts.pos ?? edge('todo', opts.to === 'bottom' ? 1 : -1), today_on: null, done_at: null });
  if (to === 'today') Object.assign(c, { pos: opts.pos ?? edge('today', 1), today_on: dateKey(), done_at: null });
  if (to === 'later') Object.assign(c, { today_on: null, done_at: null });
  if (to === 'done') c.done_at ||= new Date().toISOString();
  if (from !== 'done' && to === 'done') { state.doneCount++; if (c.done_at >= midnight) state.doneToday++; }
  if (from === 'done' && to !== 'done') { state.doneCount--; if (wasDoneToday) state.doneToday--; }
  c.pile = to; c.leaving = false;
  paint();
  save(c, { pile: to, ...opts });
}

// Hold a card until a date (or take the date off). It waits until then, and on the day it's back on the To do pile.
function setDate(c, due) {
  const today = dateKey(), was = c.pile;
  if ((c.due_on || null) === due) return;
  c.due_on = due;
  if (due && due > today) Object.assign(c, { pile: 'later', today_on: null });
  else if (c.pile === 'later') Object.assign(c, { pile: 'todo', pos: edge('todo', -1) });
  paint();
  save(c, { due_on: due });
  toast(due && due > today ? seeYou(due) : was === 'later' ? 'Back in your To-Do’s' : 'Date taken off');
}

function rename(c, text) {
  text = tidyText(text);
  if (!text || text === c.text) return false;
  c.text = text; paint();
  save(c, { text });
  return true;
}

function throwAway(c) {
  const was = { pile: c.pile, pos: c.pos };
  move(c, 'bin');
  toast('Binned', { label: 'Undo', run: () => move(c, was.pile, { pos: was.pos }) });
}

// ------------------------------------------------------------------ every screen: the logo, and the ••• menu
// the logo on the left; on the right, + Add To-Do (a blank card, from any page) and the ••• menu
function header() {
  return h('header', { class: 'bar' }, h('button', { class: 'logo-btn', type: 'button', 'aria-label': 'Doable: home', onclick: () => toToday() }, logo('span')),
    h('div', { class: 'bar-end' },
      h('button', { class: 'add-todo', type: 'button', 'aria-label': 'Add To-Do', onclick: () => openNewCard() }, h('span', { html: ICON.plus }), h('span', { class: 'add-label' }, 'Add To-Do')),
      h('button', { class: 'menu-btn', type: 'button', 'aria-label': 'Menu', 'aria-haspopup': 'menu', html: ICON.dots, onclick: openMenu })));
}
// The ••• menu: the other screens, and your account
function openMenu(e) {
  const at = e.currentTarget.getBoundingClientRect();
  const item = (label, fn) => h('button', { class: 'menu-item', type: 'button', role: 'menuitem', onclick: () => { d.close(); fn(); } }, label);
  const d = modal('menu', h('p', { class: 'menu-who' }, state.email),
    item(state.hasPassword ? 'Change password' : 'Set a password', openPassword),
    item('Sign out', signOut));
  Object.assign(d.style, { top: `${at.bottom + 8}px`, right: `${Math.max(12, innerWidth - at.right)}px` });
}

// Screens opened from the welcome go into the browser's history, so Back (on a phone) returns to it.
function opened(name) { if (view === 'home' && name !== 'home') history.pushState({ doable: name }, ''); }
function toToday() {
  if (view === 'pick') markSorted();
  if (history.state?.doable) return history.back();         // the popstate below brings Today back
  showHome();
}
window.addEventListener('popstate', () => { if (view === 'pick' || view === 'done') showHome(); });

// the → and ← keys on To-Day's: done, or later
document.addEventListener('keydown', e => {
  if ((e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || document.querySelector('dialog[open]') || e.target.closest('input, textarea')) return;
  if (view === 'home' && home?.top?.el.isConnected) { e.preventDefault(); settleTop(home.top.c, home.top.el, e.key === 'ArrowRight' ? 'done' : 'back'); }
});
// To-Do's with nothing in it: a nudge to add cards (a new account gets a welcome)
function welcome() {
  const fresh = !state.doneCount && !pile('today').length && !pile('later').length;
  return h('div', { class: 'more welcome' },
    h('h2', {}, fresh ? 'Welcome to Doable!' : 'Nothing to organise yet.'),
    h('p', { class: 'hint' }, fresh ? 'Tap Add To-Do at the top and write down one thing that needs doing. Add as many as you like.'
      : 'Your To-Do’s pile is empty. Tap Add To-Do at the top to write down anything that needs doing.'));
}

// A pile card: the task's name on the top writing line, its details on the lines underneath. A long name makes the card
// taller rather than its words smaller; the details get the lines left on the 3:2 card (at least two), then trail off.
const cardWords = c => [h('p', {}, c.text), c.notes ? h('div', { class: 'card-details' }, c.notes) : ''];
// a pencil in the top card's corner: tap it to open (and edit) it
const editMark = () => h('span', { class: 'card-hint edit-mark', 'aria-hidden': 'true', html: ICON.edit });
// above the pile, which way to swipe: what left does on the left, what right does on the right
// above To-Day's cards: ← Later and Done →, which way to swipe the card; or tap them (the card goes, as if swiped)
function swipeGuide() {
  const go = to => () => {
    if (!home?.top || home.finishing) return;
    home.top.el.style.setProperty(to === 'done' ? '--yes' : '--no', 1);   // its stamp: Ta-Dah! or Later
    settleTop(home.top.c, home.top.el, to);
  };
  return h('div', { class: 'swipe-guide' },
    h('button', { class: 'guide-later', type: 'button', 'aria-label': 'Later', onclick: go('back') }, h('span', { class: 'arrow' }, '←'), ' Later'),
    h('button', { class: 'guide-done', type: 'button', 'aria-label': 'Done', onclick: go('done') }, 'Done ', h('span', { class: 'arrow' }, '→')));
}
const dateMark = c => c.due_on ? h('span', { class: 'extras' }, chip(c)) : '';   // the details are on the card, so no details mark
const LINE = 32, RULED_TOP = 56, RULED_BOTTOM = 18;
function rule(card) {
  const p = card?.querySelector(':scope > p'), details = card?.querySelector(':scope > .card-details');
  if (!p || !details || !card.isConnected) return;
  const rows = Math.floor((card.offsetWidth / 1.5 - RULED_TOP - RULED_BOTTOM) / LINE), lines = Math.round(p.offsetHeight / LINE);
  details.style.webkitLineClamp = details.style.lineClamp = String(Math.max(2, rows - lines));
}
const rulePile = () => requestAnimationFrame(() => document.querySelectorAll('.pile-stack .sort-card').forEach(rule));
addEventListener('resize', rulePile);
document.fonts?.ready.then(rulePile);

// ------------------------------------------------------------------ the To-Do's tab: every To-Do, to pick today's
// Every card in the To-Do's (cards dated for today and yesterday's unfinished ones on top, then the rest), each with
// + Today. Tap a card to open it: edit it, give it a date, bin it. With nothing in the pile, it says so and points to Add.
let todoList = null;
function showPick() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  opened('pick');
  view = 'pick'; home = null; doneView = null;
  todoList = h('section', { class: 'todo-list', 'aria-labelledby': 'todo-title' });
  app.className = 'pick-view';
  app.replaceChildren(header(), pileTiles('todo'),
    h('div', { class: 'today-head' }, h('h1', { class: 'todo-title', id: 'todo-title' }, 'Choose what to do today')), todoList);
  paintTodos();
}
function paintTodos() {
  const todo = pile('todo').filter(c => !c.leaving);
  todoList.replaceChildren(...(todo.length ? todo.map(todoCard) : [welcome()]));
}
// a To-Do on the list: its name and details on the writing lines, and + Today; tap it to open it
function todoCard(c) {
  const el = h('article', { class: 'card todo-card', 'data-id': c.id, tabindex: '0', role: 'button', 'aria-label': `${c.text}. Open it`,
    onclick: e => { if (!e.target.closest('.add-today')) openCard(c); },
    onkeydown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openCard(c); } } },
    h('div', { class: 'words' },                             // + Today sits beside the first line; the rest runs full width
      h('button', { class: 'add-today', type: 'button', 'aria-label': `Today: ${c.text}`, onclick: () => pickToday(c, el) }, h('span', { html: ICON.plus }), 'Today'),
      h('p', { class: 't' }, c.text), c.notes ? h('p', { class: 'd' }, c.notes) : '', c.due_on ? h('p', { class: 'when' }, chip(c)) : ''));
  return el;
}
// + Today: the card flies up to the Today tab, and it's on To-Day's (with Undo)
function pickToday(c, el) {
  if (c.pile !== 'todo') return;
  const was = c.pos;
  fly(el, nav?.today);
  move(c, 'today');
  toast('On your To-Day’s', { label: 'Undo', run: () => move(c, 'todo', { pos: was }) });
}
// ------------------------------------------------------------------ Today: the date, the two piles, today's cards, the writing box
// With nothing (left) for today, the pile is there instead, to pick from.
function showHome() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  markSorted();                                             // the day's been seen
  const dateLine = h('p', { class: 'today-date' }, longDate());   // today's date, small, under the heading
  const list = h('section', { class: 'today', 'aria-labelledby': 'today-title' });
  const tiles = pileTiles('today');
  const guide = swipeGuide();
  app.replaceChildren(header(), tiles,
    h('div', { class: 'today-head' }, h('h1', { class: 'today-title', id: 'today-title' }, 'Your day, one task at a time')), dateLine, guide, list);
  app.className = 'home';
  view = 'home'; doneView = null;
  home = { todoDeck: nav.todo, todayDeck: nav.today, doneDeck: nav.done, dateLine, list, guide };
  paint();
}

// The three tabs under the header: To-Do's (every To-Do, to pick today's), Today (To-Day's, one card at a time) and
// Ta-Dah's (the ones you've done). Each page's heading says what you do there.
const TILES = {
  todo: { label: 'To-Do’s', go: () => showPick() },
  today: { label: 'Today', go: () => {
    if (view !== 'home') return toToday();
    scrollTo({ top: 0, behavior: 'smooth' });                                                  // already here
  } },
  done: { label: 'Ta-Dah’s', go: () => showDone() },
};
// the three tabs for a screen; `current` is the one it's on (none on the welcome)
let nav = null;
function pileTiles(current) {
  nav = { todo: tile('todo', current), today: tile('today', current), done: tile('done', current) };
  tileCounts();
  return h('nav', { class: 'tiles', 'aria-label': 'Pages' }, nav.todo.el, nav.today.el, nav.done.el);
}
function tileCounts() {
  if (!nav) return;
  nav.todo.set(pile('todo').length);
  nav.today.set(pile('today').filter(c => !c.leaving).length);
  nav.done.set(state.doneToday);
}
function tile(name, current) {
  const t = TILES[name], count = h('b', { class: 'tile-count', 'aria-hidden': 'true' });
  const label = h('span', { class: 'tile-label' }, h('span', { class: 'tile-name' }, t.label), count);
  const el = h('button', { class: `tile tile-${name}`, type: 'button', onclick: t.go, ...(name === current && { 'aria-current': 'page' }) },
    label);                                                 // a tab: its name and a round count
  return { el, stack: label, set(n) {                       // stack: what a card flies to, and what bumps when it lands
    count.textContent = n;
    const what = name === 'todo' ? 'waiting' : name === 'done' ? 'done today' : n === 1 ? 'To-Day' : 'To-Day’s';
    el.setAttribute('aria-label', `${t.label}: ${n} ${what}`);       // To-Do’s: 3 waiting · Today: 2 To-Day’s · Ta-Dah’s: 1 done today
  } };
}

function paint() {
  tileCounts();
  if (view === 'pick' && todoList) paintTodos();
  if (view === 'home' && home) {
    const today = pile('today').filter(c => !c.leaving);
    home.dateLine.textContent = longDate();
    home.guide.hidden = !today.length;
    if (!today.length) { home.topKey = null; home.list.className = 'today'; home.list.replaceChildren(moreToday()); }   // nothing (left) on To-Day’s
    else if (!home.finishing) showTop(today);
  }
  if (view === 'done' && doneView) doneView.refresh();
}

// Nothing (left) on To-Day’s. With To-Do’s waiting, it says how many and asks you to pick some (Fancy a few more? once
// you’ve done some). Yes goes back to the pile screen, with every To-Do left, from the top. Nah wraps up the day: Doable
// stops asking until tomorrow (Pick more on the To-Do’s tile still works). With no To-Do’s either, it asks for cards
// (or, if you’ve done some today, Ta-Dah! All done: add more or kick back).
const todos = n => `${n} To-Do${n === 1 ? '' : '’s'}`;   // 1 To-Do, 2 To-Do’s
function moreToday() {
  const done = state.doneToday > 0, waiting = pile('todo').length;
  const fresh = !done && !state.doneCount && !pile('later').length;   // a new account
  if (!waiting) return h('div', { class: 'more' },            // nothing in the pile either: just the words
    h('h2', {}, done ? 'Ta-Dah! All done.' : fresh ? 'Welcome to Doable!' : 'A clean slate!'),
    h('p', { class: 'hint' }, done ? 'If you want, add more cards, or just kick back and relax for a bit!'
      : fresh ? 'Tap Add To-Do at the top and write down one thing that needs doing. Add as many as you like.'
      : 'Nothing on To-Day’s and no To-Do’s waiting. Tap Add To-Do at the top to write one down.'));
  if (restingToday()) return h('div', { class: 'more rest' },
    h('h2', {}, done ? 'That’s a wrap.' : 'A rest day.'),
    h('p', { class: 'hint' }, done ? `${tadahs(state.doneToday)} today. See you tomorrow.` : 'Lovely. See you tomorrow.'));
  if (!done) return h('div', { class: 'more' },              // nothing picked yet: one green button
    h('h2', {}, 'Nothing on To-Day’s yet.'),
    h('p', { class: 'hint' }, `You’ve got ${todos(waiting)} waiting.`),
    h('button', { class: 'btn pick-today', type: 'button', onclick: () => showPick() }, 'Pick today’s cards'));
  return h('div', { class: 'more' },
    h('h2', {}, 'Ta-Dah! All done.'),
    h('p', { class: 'hint' }, `${todos(waiting)} still waiting. Fancy a few more?`),
    h('div', { class: 'more-actions' },
      h('button', { class: 'btn secondary nah', type: 'button', onclick: () => { restToday(); paint(); } }, 'Nah, I’m done'),
      h('button', { class: 'btn primary yes', type: 'button', onclick: () => showPick() }, 'Yes')));
}
// "Nah": remembered on this device until tomorrow
const REST = 'doable-rest-day';
function restingToday() { try { return localStorage.getItem(REST) === dateKey(); } catch { return false; } }
function restToday() { try { localStorage.setItem(REST, dateKey()); } catch {} }
// back at it after a Nah (a card onto To-Day’s or into the To-Do’s, or a new card): finishing again asks again
function backAtIt() { try { localStorage.removeItem(REST); } catch {} }

// To-Day’s as cards: the top card only, fanned over the rest, with Done. One thing at a time, against list paralysis.
// Tap the card to open it. Swipe right (or tap Done →) when it's done (Ta-Dah!), left (or ← Later) for later (the back of
// today's cards); the next comes up.
function showTop(today) {
  const top = today[0];
  const key = [top.id, top.text, top.notes || '', top.due_on || '', Math.min(today.length, 3)].join('|');
  if (home.topKey === key) return;
  const fresh = home.topKey?.split('|')[0] !== String(top.id);
  home.topKey = key;
  let moved = false;                                        // a swipe isn't a tap
  const el = h('div', { class: 'card sort-card today-top', role: 'button', tabindex: '0', 'aria-label': `${top.text}. Open it`,
    onclick: () => { if (moved) { moved = false; return; } openCard(top); },
    onkeydown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openCard(top); } } },
    cardWords(top), dateMark(top), editMark(),
    h('span', { class: 'stamp yes', 'aria-hidden': 'true' }, 'Ta-Dah!'), h('span', { class: 'stamp no', 'aria-hidden': 'true' }, 'Later'));
  home.top = { c: top, el };
  // pull it right: done; left: back in the To-Do's
  let x0 = null, dx = 0;
  el.addEventListener('pointerdown', e => { if (e.button || home.finishing) return; x0 = e.clientX; dx = 0; moved = false; el.setPointerCapture(e.pointerId); el.classList.add('dragging'); });
  el.addEventListener('pointermove', e => {
    if (x0 == null) return;
    dx = e.clientX - x0;
    if (Math.abs(dx) > 6) moved = true;
    el.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
    el.style.setProperty('--yes', Math.max(0, Math.min(1, dx / 110)));
    el.style.setProperty('--no', Math.max(0, Math.min(1, -dx / 110)));
  });
  const up = () => {
    if (x0 == null) return;
    x0 = null; el.classList.remove('dragging');
    if (dx > 90) return settleTop(top, el, 'done');
    if (dx < -90) return settleTop(top, el, 'back');
    el.animate([{ transform: el.style.transform || 'none' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    el.style.transform = '';
    el.style.setProperty('--yes', 0); el.style.setProperty('--no', 0);
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  home.list.className = 'today as-cards';
  home.list.replaceChildren(h('div', { class: 'stage today-stage' }, h('div', { class: 'pile-stack' },
    ...(today.length > 2 ? [h('div', { class: 'card under u2' })] : []), ...(today.length > 1 ? [h('div', { class: 'card under u1' })] : []), el)));
  rule(el);
  if (fresh && !calm.matches) el.animate([{ transform: 'translateY(10px) scale(.96)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
}
// To-Day's top card, swiped (or the → and ← keys): done (Ta-Dah!, with Undo), or later (to the back of today's cards, for later
// today). It flies off, then the next card comes up. (Not today, back in the To-Do's, is in its popup.)
async function settleTop(c, el, to) {
  if (c.leaving || !home) return;
  c.leaving = true; home.finishing = true;
  const dir = to === 'done' ? 1 : -1;
  if (!calm.matches) await el.animate([{ transform: el.style.transform || 'none' }, { transform: `translate(${dir * 110}vw, -30px) rotate(${dir * 16}deg)` }],
    { duration: 320, easing: 'ease-in', fill: 'forwards' }).finished;
  if (home) home.finishing = false;
  if (to === 'done') doneLater(c);
  else { home.topKey = null; move(c, 'today'); toast(pile('today').length > 1 ? 'OK, later today' : 'It’s the only one left!'); }
}
const chip = c => c.due_on ? h('span', { class: 'chip' }, h('span', { html: ICON.cal }), shortDay(c.due_on)) : '';
const noteMark = c => c.notes ? h('span', { class: 'note-mark', title: 'Has details', 'aria-label': 'Has details', html: ICON.notes }) : '';

function fly(from, toDeck, ghost) {
  if (calm.matches || from.isConnected === false || !toDeck) return Promise.resolve();
  const a = from.getBoundingClientRect(), b = toDeck.stack.getBoundingClientRect();
  ghost ||= from.cloneNode(true);
  ghost.classList.add('ghost');
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.append(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const s = Math.max(b.width / a.width, 0.06);
  return ghost.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(6deg)`, opacity: 0.5 }],
    { duration: 540, easing: 'cubic-bezier(.55, 0, .2, 1)' }).finished.then(() => {
    ghost.remove();
    toDeck.stack.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  });
}

// ------------------------------------------------------------------ speaking to-do's in
// Listening: what's heard goes to heard(final, interim) as it comes; each pause ends a final piece. Tap the microphone
// again to stop. done() once it has stopped, however it ends.
let rec = null;
// stop listening (now: drop anything not yet heard). If the browser never says it has stopped, tidy up anyway.
function stopListening(now) {
  const r = rec;
  if (!r) return;
  try { now ? r.abort() : r.stop(); } catch {}
  clearTimeout(r.safety);
  r.safety = setTimeout(() => r.finish?.(), 1500);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopListening(true); });
function listen(heard, done) {
  let r;
  try { r = new SR(); } catch { toast('Voice isn’t available here. You can type instead.'); return false; }
  rec = r;
  r.lang = navigator.language || 'en-GB';
  r.interimResults = true;
  r.continuous = true;
  r.onresult = e => {
    if (rec !== r) return;                                  // stopped already: ignore anything late
    const finals = [], interim = [];
    for (const x of e.results) (x.isFinal ? finals : interim).push(x[0].transcript.trim());
    heard(finals.filter(Boolean), interim.join(' ').trim());
  };
  r.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('The microphone is blocked. You can type instead.');
    else if (e.error === 'no-speech') toast('Didn’t catch that. Try again?');
    else if (e.error !== 'aborted') toast('Voice isn’t working just now. You can type instead.');
  };
  r.finish = () => {                                        // once, however it ends
    r.finish = null; clearTimeout(r.safety);
    if (rec === r) rec = null;
    done();
  };
  r.onend = () => r.finish?.();
  try { r.start(); } catch { r.finish(); toast('Voice isn’t working just now. You can type instead.'); return false; }
  return true;
}

// Split what was said into to-do's: at each pause (a new line), at full stops, commas and semicolons, and at the words
// people use between jobs ("then", "after that", "also"). "And" only splits when both sides have a few words of
// their own, so "fish and chips" stays one. Openers like "I need to" are dropped, and each starts with a capital.
const OPENER = /^(?:(?:and|so|um+|uh+|er+m?|ok(?:ay)?|right|oh|well|also|then|plus)\b[\s,]*)*(?:(?:I(?:'ve| have)? (?:need|have|got|must|should|want) to|I've got to|I gotta|I must|I should|need to|got to|have to|remember to|don't forget to|do not forget to|must|gotta)\b\s*)?/i;
function splitTasks(text) {
  return text
    .split(/[\n.!?;,]+|\s*\b(?:and then|and also|after that|then|also|plus|oh and)\b\s*/i)
    .flatMap(part => {
      const words = part.trim().split(/\s+/), out = [];
      let cur = [];
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        // "and" with two or more words either side (not counting a leading "and")
        if (/^and$/i.test(w) && cur.length >= 2 && words.length - i - 1 >= 2) { out.push(cur.join(' ')); cur = []; continue; }
        cur.push(w);
      }
      out.push(cur.join(' '));
      return out;
    })
    .map(t => tidyText(t.replace(OPENER, '')).replace(/^(?:and|the end)$/i, ''))
    .filter(t => t.length > 1)
    .map(t => (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 500));
}

// Open the browser's own date picker. A date means "not until then", so the earliest is tomorrow.
function openPicker(input) {
  input.min = dateKey(addDays(1));
  try { input.showPicker(); } catch { input.focus(); input.click(); }
}
// The date field behind a calendar button. It's invisible and sits on top of the button, so a tap on a phone lands on it
// and opens the phone's own date picker (an iPhone won't open one from code); with a mouse, a click opens it with
// showPicker. Phones ignore min, so a day before tomorrow is turned away. current() is the date it has now (if any).
function dateInput(current, onPick) {
  const input = h('input', { type: 'date', tabindex: '-1', 'aria-hidden': 'true', min: dateKey(addDays(1)) });
  input.value = current() || '';
  input.addEventListener('click', () => { if (mouse.matches) openPicker(input); });
  input.addEventListener('change', () => {
    const v = input.value, now = current() || '';
    if (!v || v === now) return;
    if (v <= dateKey()) { input.value = now; toast('Pick tomorrow or later'); return; }
    onPick(v);
  });
  return input;
}

// ------------------------------------------------------------------ popups
function modal(cls, ...content) {
  const d = h('dialog', { class: cls }, ...content);
  // a tap outside the popup (on the dimmed page) closes it
  d.addEventListener('click', e => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  });
  d.addEventListener('close', () => {
    if (d.contains(toastEl)) { document.body.append(toastEl); if (toastEl.classList.contains('show')) toastEl.showPopover(); }
    d.remove();
  });
  document.body.append(d);
  d.showModal();
  if (toastEl.matches(':popover-open')) { d.append(toastEl); toastEl.hidePopover(); toastEl.showPopover(); }   // a message showing comes along, Undo and all
  return d;
}
const upSheet = (cls, ...content) => modal(`pop ${cls}`, ...content);   // a popup in the middle of the screen
const closeButton = (label, fn) => h('button', { class: 'x', type: 'button', 'aria-label': label, html: ICON.close, onclick: fn });

// Add a card: a blank card to fill in, with the date button in its corner, and room for details. With a date it's set
// aside until then, and that day it's back on the To do pile. Without one, it goes on today's list (to = 'today', from
// Today) or on top of the To do pile (to = 'pile', from the first screen). added(card) is told about it.
function openNewCard() {
  let due = null, busy = false;
  const field = h('textarea', { class: 'sheet-name', rows: 1, maxlength: 500, placeholder: 'What needs doing?', 'aria-label': 'What needs doing?',
    enterkeyhint: 'done', autocomplete: 'off' });
  // as tall as its words (two lines while it's empty, so What needs doing? has room to wrap)
  const grow = () => { field.style.height = 'auto'; field.style.height = `${Math.max(field.scrollHeight, field.value ? 0 : 64)}px`; };
  field.addEventListener('input', grow);
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  const nameRow = h('div', { class: 'name-row' }, field);
  const details = h('textarea', { class: 'sheet-details', rows: 4, maxlength: 5000, 'aria-label': 'Details', placeholder: 'Add details' });
  const box = h('div', { class: 'card name-box new-card' }, nameRow, details);   // one card: the name on top, the details below
  details.addEventListener('input', () => { details.style.height = 'auto'; details.style.height = `${Math.max(details.scrollHeight, 96)}px`; });
  const add = h('button', { class: 'btn primary', type: 'submit' });         // with a date: Save for …
  // Not today (to the bottom of the To-Do's) and Today (onto To-Day's), like a card's popup
  const choices = [h('button', { class: 'btn secondary', type: 'submit', 'data-to': 'todo' }, 'Not today'),
    h('button', { class: 'btn primary', type: 'submit', 'data-to': 'today' }, 'Today')];
  const actions = h('div', { class: 'actions' }, choices);

  // the date button: a calendar icon, or the date it's set aside until (with a × to take it off)
  const input = dateInput(() => due, v => setDue(v));
  const corner = h('span', { class: 'date-corner' });
  function setDue(v) {
    due = v || null; input.value = due || '';
    add.textContent = due ? `Save for ${dayWord(due)}` : '';
    actions.replaceChildren(...(due ? [add] : choices));      // a date: just Save for …
    corner.replaceChildren(...[due && h('button', { class: 'date-clear', type: 'button', 'aria-label': 'Take the date off', html: ICON.close, onclick: () => setDue(null) }),
      h('span', { class: 'picker' }, h('button', { class: `date-btn${due ? ' set' : ''}`, type: 'button', onclick: () => openPicker(input),
        'aria-label': due ? `Date: ${dayName(due)}. Change it` : 'Add a date' }, h('span', { html: ICON.cal }), due ? h('span', {}, shortDay(due)) : ''), input)].filter(Boolean));
  }
  setDue(null);

  // put the card away: into the To-Do's, onto To-Day's, or (with a date) until then. True once it's saved.
  async function addIt(into) {
    const text = tidyText(field.value);
    if (!text) { field.focus(); return false; }
    if (busy) return false;
    if (due) into = 'later';
    busy = true; actions.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      const { card } = await api('POST', '/api/cards', { text, notes: details.value, due_on: due, pile: into === 'today' ? 'today' : undefined,
        at: into === 'todo' ? 'bottom' : undefined, date: dateKey() });
      cards.set(card.id, card);
      backAtIt();
      paint();
      if (due) toast(seeYou(due));
      else toast(into === 'today' ? 'Added to your To-Day’s' : 'Added to your To-Do’s');
      next();                                                // a blank card for the next one
      return true;
    } catch (err) {
      busy = false; actions.querySelectorAll('button').forEach(b => { b.disabled = false; });
      if (!err.quiet) toast(err.message);
      return false;
    }
  }
  // the button tapped (Enter: the To-Do's)
  const form = h('form', { class: 'new-card-form', onsubmit: e => { e.preventDefault(); addIt(e.submitter?.dataset.to || 'todo'); } },
    h('div', { class: 'sheet-top' }, closeButton('Close', () => d.close()),
      h('span', { class: 'top-right' }, h('button', { class: 'speak-btn', type: 'button', onclick: () => speak() }, h('span', { html: ICON.mic }), 'Add by speech'), corner)),
    box, actions,
    // That's all for now: closes it (anything written but not yet put away goes into the To-Do's first, or for its date)
    h('button', { class: 'btn quiet all-done', type: 'button', onclick: async () => {
      if (tidyText(field.value) && !(await addIt('todo'))) return;
      d.close();
    } }, 'That’s all for now'));
  // after Not today, Today or Save for: the card's put away and a blank one takes its place, ready for the next to-do
  function next() {
    field.value = ''; details.value = ''; details.style.height = '';
    setDue(null); grow();
    busy = false; actions.querySelectorAll('button').forEach(b => { b.disabled = false; });
    if (!calm.matches) box.animate([{ transform: 'translateY(10px) scale(.97)', opacity: .4 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' });
    field.focus();
  }
  const pane = h('div', {}, form);                          // the typed card, or the speech view in its place
  const d = upSheet('card-sheet new-card-sheet', pane);
  d.addEventListener('close', () => stopListening(true));   // closing the popup stops listening
  grow();
  field.focus();

  // Add by speech: say several to-do's in one go; they're split into a list to check, then all added at once
  function speak() {
    const back = () => { stopListening(true); pane.replaceChildren(form); field.focus(); };
    pane.replaceChildren(speechView(() => d.close(), back));
  }
}

// The speech view in the Add popup. Tap the microphone and say your to-do's; each one comes up on a list as it's heard,
// to fix, bin or add to. Then Not today (all into the To-Do's) or Today (all onto To-Day's). Where the browser can't
// listen, a box takes the keyboard's own dictation (or typing) instead, split the same way.
function speechView(close, back) {
  let items = [], kept = [], busy = false;                    // kept: the list before this round of listening
  const list = h('ol', { class: 'spoken-list' });
  const live = h('p', { class: 'spoken-live', 'aria-live': 'polite' });
  const count = h('p', { class: 'spoken-count' });
  const choices = [h('button', { class: 'btn secondary', type: 'button', onclick: () => addAll('todo') }, 'Not today'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => addAll('today') }, 'Today')];
  const actions = h('div', { class: 'actions' }, choices);

  function paintList() {
    items = items.filter(t => tidyText(t));
    list.replaceChildren(...items.map((t, i) => {
      const input = h('input', { class: 'spoken-item', type: 'text', maxlength: 500, 'aria-label': `To-do ${i + 1}`, enterkeyhint: 'done', autocomplete: 'off' });
      input.value = t;
      input.addEventListener('input', () => { items[i] = input.value; kept = [...items]; });
      input.addEventListener('blur', () => { if (!tidyText(input.value)) { items.splice(i, 1); kept = [...items]; paintList(); } });
      input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); input.blur(); } });
      return h('li', {}, input, h('button', { class: 'row-bin', type: 'button', 'aria-label': `Remove ${t}`, html: ICON.bin,
        onclick: () => { items.splice(i, 1); kept = [...items]; paintList(); } }));
    }));
    const n = items.length;
    count.textContent = n ? `${n} to-do${n === 1 ? '' : '’s'}` : '';
    list.hidden = !n;
    choices.forEach(b => { b.disabled = !n || busy; });
  }

  // the microphone (where the browser can listen), or a box for the keyboard's dictation
  let talk;
  if (SR) {
    const mic = h('button', { class: 'big-mic', type: 'button', 'aria-label': 'Start listening', html: ICON.mic });
    const label = h('p', { class: 'mic-label' }, 'Tap to start');
    const stopped = () => {
      mic.classList.remove('listening'); mic.setAttribute('aria-label', 'Start listening');
      label.textContent = items.length ? 'Tap to say more' : 'Tap to start'; live.textContent = '';
    };
    mic.addEventListener('click', () => {
      if (rec) { stopListening(); return; }
      kept = [...items];
      const ok = listen((finals, interim) => {
        items = [...kept, ...finals.flatMap(splitTasks)];
        live.textContent = interim;
        paintList();
      }, stopped);
      if (!ok) return;
      mic.classList.add('listening'); mic.setAttribute('aria-label', 'Stop listening');
      label.textContent = 'Listening… tap when you’re done';
    });
    talk = h('div', { class: 'speak-talk' }, mic, label, live);
  } else {
    const box = h('textarea', { class: 'spoken-text', rows: 4, 'aria-label': 'Your to-do’s', placeholder: 'Tap the microphone on your keyboard and say them all' });
    const split = h('button', { class: 'btn secondary', type: 'button', onclick: () => {
      const more = splitTasks(box.value);
      if (!more.length) { box.focus(); return; }
      items = [...items, ...more]; box.value = ''; paintList();
    } }, 'Make the list');
    talk = h('div', { class: 'speak-talk typed' }, box, split);
  }

  async function addAll(into) {
    const texts = items.map(tidyText).filter(Boolean);
    if (!texts.length || busy) return;
    stopListening(true);
    busy = true; paintList();
    let added = 0;
    try {
      for (const text of texts) {                                // one at a time, so they keep the order they were said in
        const { card } = await api('POST', '/api/cards', { text, pile: into === 'today' ? 'today' : undefined, at: 'bottom', date: dateKey() });
        cards.set(card.id, card); added++;
      }
    } catch (err) {
      if (!err.quiet) toast(err.message);
    }
    if (added) { backAtIt(); paint(); }
    if (added < texts.length) {                                  // keep what didn't go in, to try again
      items = texts.slice(added); busy = false; paintList();
      return;
    }
    close();
    toast(`${added === 1 ? '1 card' : `${added} cards`} added to your ${into === 'today' ? 'To-Day’s' : 'To-Do’s'}`);
  }

  paintList();
  return h('div', { class: 'speak-view' },
    h('div', { class: 'sheet-top' }, h('button', { class: 'btn quiet type-instead', type: 'button', onclick: back }, h('span', { html: ICON.prev }), 'Type instead'),
      closeButton('Close', close)),
    h('h2', {}, 'Speak your to-do’s'),
    h('p', { class: 'hint' }, 'Say everything on your mind, one after another. Each one becomes its own card.'),
    talk, count, list, actions);
}

// A card's sheet (tap a card in Today, or a search result): × and the date button at the top; the name and details, both
// editable (saved as you tap away); then Not today (back on the To do pile) and Done, and a small Throw away.
function openCard(c) {
  const field = h('textarea', { class: 'sheet-name', rows: 1, maxlength: 500, 'aria-label': 'Name', enterkeyhint: 'done' });
  field.value = c.text;
  const grow = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px`; };
  field.addEventListener('input', grow);
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); field.blur(); } });
  field.addEventListener('blur', () => { if (!tidyText(field.value)) field.value = c.text; else if (rename(c, field.value)) toast('Saved'); grow(); });
  const notes = detailsField(c);
  const act = (label, cls, fn) => h('button', { class: `btn ${cls}`, type: 'button', onclick: () => { d.close(); fn(); } }, label);
  const actions = {
    today: [act('Not today', 'secondary', () => { move(c, 'todo', { to: 'bottom' }); toast('Back in your To-Do’s'); }), act('Done', 'go', () => doneLater(c))],
    todo: [act('Today', 'primary', () => move(c, 'today'))],
    later: [act('Today', 'primary', () => move(c, 'today'))],
    done: [act('Bin it', 'secondary', () => throwAway(c)), act('Put back in To-Do’s', 'primary', () => { move(c, 'todo'); toast('Back in your To-Do’s'); })],
  }[c.pile];
  const d = upSheet('card-sheet',
    h('div', { class: 'sheet-top' }, closeButton('Close', () => d.close()), c.pile !== 'done' && dateButton(c, () => d.close())),
    h('div', { class: 'card name-box' }, field, notes.el),        // one card: the name on top, the details below
    h('div', { class: 'actions' }, actions),
    c.pile !== 'done' && h('button', { class: 'btn quiet throw', type: 'button', onclick: () => { d.close(); throwAway(c); } }, 'Bin it'));
  d.addEventListener('close', () => { rename(c, field.value); notes.save(); });
  requestAnimationFrame(() => { grow(); notes.grow(); });
}
// a card's details: editable, saved when you tap away
function detailsField(c) {
  const el = h('textarea', { class: 'sheet-details', rows: 4, maxlength: 5000, 'aria-label': 'Details', placeholder: 'Add details' });
  el.value = c.notes || '';
  const grow = () => { el.style.height = 'auto'; el.style.height = `${Math.max(el.scrollHeight, 128)}px`; };
  const save = () => {
    const v = el.value.replace(/[ \t]+$/gm, '').trim() || null;
    if (v === (c.notes || null)) return;
    c.notes = v; paint(); saveCard(c, { notes: v }); toast('Saved');
  };
  el.addEventListener('input', grow);
  el.addEventListener('blur', save);
  return { el, grow, save };
}
const saveCard = (c, body) => save(c, body);
// The date button at the top right of a card's sheet: a calendar icon, or the date the card's held until (with a × to take
// it off). Picking a date holds the card until then; that day it's back on the To do pile.
function dateButton(c, closeSheet) {
  const input = dateInput(() => c.due_on, v => { closeSheet(); setDate(c, v); });
  const btn = h('button', { class: `date-btn${c.due_on ? ' set' : ''}`, type: 'button', onclick: () => openPicker(input),
    'aria-label': c.due_on ? `Date: ${dayName(c.due_on)}. Change it` : 'Add a date' },
    h('span', { html: ICON.cal }), c.due_on ? h('span', {}, shortDay(c.due_on)) : '');
  return h('span', { class: 'date-corner' }, c.due_on && h('button', { class: 'date-clear', type: 'button', 'aria-label': 'Take the date off', html: ICON.close,
    onclick: () => { closeSheet(); setDate(c, null); } }), h('span', { class: 'picker' }, btn, input));
}
function doneLater(c) {
  const was = c.pos;
  move(c, 'done');
  home?.doneDeck.stack.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 320 });
  toast('Ta-Dah!', { label: 'Undo', run: () => move(c, 'today', { pos: was }) });
}

// ------------------------------------------------------------------ Done history
// Search your completed tasks; a calendar (today selected to start with) marking the days you completed tasks. Tap a day to
// see what was done; tap a task to open it in place: its name and details editable, and Put back in To do.
function showDone() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  if (view === 'pick') markSorted();                        // leaving the first screen counts as having been through it
  opened('done');
  const today = dateKey();
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1), selected = today, openId = null;
  let query = '', found = [], foundFor = null, asked = 0, timer = 0;
  let calOpen = false, back = 30, older = false;           // the list of the last `back` days, or (Calendar) the month
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Search your Ta-Dah’s', 'aria-label': 'Search your Ta-Dah’s',
    enterkeyhint: 'search', autocomplete: 'off', spellcheck: 'false' });
  const clear = h('button', { class: 'clear', type: 'button', 'aria-label': 'Clear the search', html: ICON.close,
    onclick: () => { search.value = ''; search.dispatchEvent(new Event('input')); search.focus(); } });
  const wrap = h('div', { class: 'search-wrap' }, h('span', { class: 'glass', html: ICON.search }), search, clear);
  const body = h('div', { class: 'done-body' });
  view = 'done'; home = null;
  app.className = 'done-view';
  const calBtn = h('button', { class: 'cal-toggle', type: 'button', 'aria-label': 'Calendar', 'aria-pressed': 'false', onclick: () => {
    calOpen = !calOpen; openId = null; calBtn.setAttribute('aria-pressed', String(calOpen)); render(); if (calOpen) fetchMonth();
  } }, h('span', { html: ICON.cal }), h('span', { class: 'cal-label' }, 'Calendar'));
  app.replaceChildren(header(), pileTiles('done'), h('div', { class: 'done-top' }, h('h1', { class: 'page-title' }, 'See what you did'), calBtn), wrap, body);
  doneView = { refresh: render };
  search.addEventListener('input', () => {
    clearTimeout(timer);
    query = search.value.trim();
    wrap.classList.toggle('has-query', !!search.value);
    if (query) timer = setTimeout(find, 250);
    render();
  });
  render();
  fetchRecent();

  // the list: the last `back` days' Ta-Dah's (and whether there are any before them)
  async function fetchRecent() {
    const from = addDays(-(back - 1)), to = addDays(1), want = back, enc = encodeURIComponent;
    from.setHours(0, 0, 0, 0); to.setHours(0, 0, 0, 0);
    try {
      const data = await api('GET', `/api/calendar?from=${enc(from.toISOString())}&to=${enc(to.toISOString())}&start=${today}&end=${today}`);
      merge(data.cards);
      if (want === back) older = !!data.older;
      if (doneView) render();
    } catch (e) { if (!e.quiet) toast(e.message); }
  }

  // the weeks shown: Monday on or before the 1st, to Sunday on or after the last day
  function range() {
    const start = addDays(-((month.getDay() + 6) % 7), month);
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    return { start, end: addDays(6 - (last.getDay() + 6) % 7, last) };
  }
  async function fetchMonth() {
    const { start, end } = range(), shown = month.getTime(), enc = encodeURIComponent;
    try {
      const data = await api('GET', `/api/calendar?from=${enc(start.toISOString())}&to=${enc(addDays(1, end).toISOString())}&start=${dateKey(start)}&end=${dateKey(end)}`);
      merge(data.cards);
      if (doneView && shown === month.getTime()) render();
    } catch (e) { if (!e.quiet) toast(e.message); }
  }
  async function find() {
    const ask = ++asked, q = query;
    try {
      const data = await api('GET', `/api/search?q=${encodeURIComponent(q)}`);
      if (ask !== asked) return;                            // a newer search has gone out
      merge(data.cards);
      found = data.cards.map(c => c.id); foundFor = q;
      if (doneView) render();
    } catch (e) { if (!e.quiet) toast(e.message); }
  }
  function showMonth(m) { month = m; render(); fetchMonth(); }
  function render() { if (view === 'done') body.replaceChildren(...(query ? results() : calOpen ? calendar() : recent())); }

  // Today (always), then each earlier day with Ta-Dah's, newest first; Show earlier for the 30 days before
  function recent() {
    const { done: days } = byDay(), out = [];
    for (let i = 0; i < back; i++) {
      const k = dateKey(addDays(-i)), list = (days.get(k) || []).slice().sort((a, b) => b.done_at.localeCompare(a.done_at));
      if (i && !list.length) continue;
      out.push(h('section', { class: 'day' }, h('h3', { class: 'day-head' }, dayName(k)),
        list.length ? h('div', { class: 'rows' }, list.map(c => doneCard(c, null))) : h('p', { class: 'note' }, 'No Ta-Dah’s yet today. The first one’s the best.')));
    }
    if (older) out.push(h('button', { class: 'btn secondary earlier', type: 'button', onclick: () => { back += 30; fetchRecent(); } }, 'Show earlier'));
    return out;
  }

  // what's on each day: the Ta-Dah's done then, and the To-Do's saved for it (still waiting for a day ahead, or back
  // in the To-Do's today)
  function byDay() {
    const done = new Map(), due = new Map(), put = (m, k, c) => { if (!m.has(k)) m.set(k, []); m.get(k).push(c); };
    for (const c of cards.values()) {
      if (c.pile === 'done') put(done, dateKey(new Date(c.done_at)), c);
      else if (c.due_on && (c.due_on > today ? c.pile === 'later' : c.due_on === today && c.pile !== 'bin')) put(due, c.due_on, c);
    }
    return { done, due };
  }
  function calendar() {
    const { done: days, due: plans } = byDay();
    const { start, end } = range(), cells = [];
    for (let day = start; day <= end; day = addDays(1, day)) {
      const k = dateKey(day), done = (days.get(k) || []).length, due = (plans.get(k) || []).length;
      if (day.getMonth() !== month.getMonth()) { cells.push(h('span', { class: 'cell out', 'aria-hidden': 'true' })); continue; }
      cells.push(h('button', { class: `cell${k === today ? ' now' : ''}${k === selected ? ' sel' : ''}${done ? ' has-done' : ''}${due ? ' has-due' : ''}`,
        type: 'button', 'aria-pressed': String(k === selected), onclick: () => { selected = k; openId = null; render(); },
        'aria-label': [dayName(k), done && tadahs(done), due && `${todos(due)} saved for it`].filter(Boolean).join(', ') },
      h('span', { class: 'n' }, day.getDate()), h('span', { class: 'dots' }, h('i', { class: 'dot' }), h('i', { class: 'dot due' }))));
    }
    const step = n => showMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
    const list = (days.get(selected) || []).slice().sort((a, b) => a.done_at.localeCompare(b.done_at));
    const planned = (plans.get(selected) || []).slice().sort((a, b) => a.pos - b.pos);
    const ahead = [...plans.entries()].filter(([k]) => k > today).sort(([a], [b]) => a.localeCompare(b)).flatMap(([, cs]) => cs);
    const summary = [planned.length && todos(planned.length), list.length && tadahs(list.length)].filter(Boolean).join(' · ');
    const nothing = selected > today ? 'Nothing saved for this day yet.' : selected === today ? 'No Ta-Dah’s yet today. The first one’s the best.' : 'A rest day.';
    return [
      h('div', { class: 'cal-nav' },
        h('button', { class: 'nav-btn', type: 'button', 'aria-label': 'Previous month', html: ICON.prev, onclick: () => step(-1) }),
        h('h2', { 'aria-live': 'polite' }, month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
        h('button', { class: 'nav-btn', type: 'button', 'aria-label': 'Next month', html: ICON.next, onclick: () => step(1) })),
      h('div', { class: 'cal-grid cal-head', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5, 6].map(i => h('span', {}, addDays(i, new Date(2024, 0, 1)).toLocaleDateString(undefined, { weekday: 'short' })))),
      h('div', { class: 'cal-grid' }, cells),
      h('h3', { class: 'day-head' }, dayName(selected), h('span', {}, summary)),
      planned.length || list.length ? h('div', { class: 'rows' }, planned.map(c => dueCard(c, false)), list.map(c => doneCard(c, false)))
        : h('p', { class: 'note' }, nothing),
      // today: everything saved for a day ahead, soonest first
      ...(selected === today && ahead.length ? [h('h3', { class: 'day-head ahead-head' }, 'Coming up', h('span', {}, todos(ahead.length))),
        h('div', { class: 'rows' }, ahead.map(c => dueCard(c, true)))] : []),
    ];
  }

  // a To-Do saved for a day: its name and the day; tap to open it (change or take off the date, Today, Bin it)
  function dueCard(c, withDay) {
    const when = c.due_on === today ? 'Back in your To-Do’s today' : withDay ? `Saved for ${dayWord(c.due_on)}` : 'Saved for this day';
    return h('article', { class: 'card done-card due-card' },
      h('button', { class: 'done-head', type: 'button', onclick: () => openCard(c) },
        h('span', { class: 'what' }, h('span', { class: 't' }, c.text, noteMark(c)),
          h('span', { class: 'sub' }, h('span', { class: 'due-ico', html: ICON.cal }), when)),
        h('span', { class: 'chev', html: ICON.next })));
  }

  function results() {
    if (foundFor !== query) return [h('p', { class: 'note' }, 'Looking…')];
    const list = found.map(id => cards.get(id)).filter(c => c && c.pile === 'done');
    if (!list.length) return [h('p', { class: 'note' }, `No Ta-Dah’s with “${query}”.`)];
    return [h('h3', { class: 'day-head' }, tadahs(list.length), ''), h('div', { class: 'rows' }, list.map(c => doneCard(c, true)))];
  }

  // a completed task: a green tick and its name (in the calendar, when it was done; in a search, which day too), and a bin
  // on the right; tap it to open it in place (name and details editable, Put back in To-Do's, Bin it). withDay: true, false,
  // or null for the list.
  function doneCard(c, withDay) {
    const isOpen = openId === c.id;
    const when = withDay ? `${onDay(c.done_at, 'Done')} at ${timeOf(c.done_at)}` : `Done at ${timeOf(c.done_at)}`;
    const toggle = () => { openId = isOpen ? null : c.id; render(); };
    const head = h('button', { class: 'done-head', type: 'button', 'aria-expanded': String(isOpen), onclick: toggle },
      h('span', { class: 'ok', html: ICON.check }),
      h('span', { class: 'what' }, isOpen ? '' : h('span', { class: 't' }, c.text, noteMark(c)),
        isOpen || withDay !== null ? h('span', { class: 'sub' }, when) : ''),
      isOpen ? h('span', { class: 'chev', html: ICON.up }) : '');
    if (!isOpen) return h('article', { class: 'done-card' }, head,       // and a bin on the right: binned (with Undo), unopened
      h('button', { class: 'row-bin', type: 'button', 'aria-label': `Bin it: ${c.text}`, html: ICON.bin, onclick: () => throwAway(c) }));
    const name = h('textarea', { class: 'sheet-name', rows: 1, maxlength: 500, 'aria-label': 'Name', enterkeyhint: 'done' });
    name.value = c.text;
    const grow = () => { name.style.height = 'auto'; name.style.height = `${name.scrollHeight}px`; };
    name.addEventListener('input', grow);
    name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); name.blur(); } });
    name.addEventListener('blur', () => { if (!tidyText(name.value)) name.value = c.text; else if (rename(c, name.value)) toast('Saved'); });
    const notes = detailsField(c);
    requestAnimationFrame(() => { grow(); notes.grow(); });
    return h('article', { class: 'card done-card open' }, name, head, h('div', { class: 'details-box' }, notes.el),
      h('div', { class: 'done-actions' },
        h('button', { class: 'btn primary put-back', type: 'button', onclick: () => { move(c, 'todo'); toast('Back in your To-Do’s'); } },
          h('span', { html: ICON.topile }), 'Put back in To-Do’s'),
        h('button', { class: 'btn secondary bin-it', type: 'button', onclick: () => throwAway(c) }, h('span', { html: ICON.bin }), 'Bin it')));
  }
}

// ------------------------------------------------------------------ toast (a popover, so it shows over dialogs too)
let toastTimer = 0;
function toast(message, action) {
  clearTimeout(toastTimer);
  // An open dialog makes the rest of the page inert, so the toast must sit inside it for Undo to be clickable.
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
  if (toastEl.parentElement !== host) host.append(toastEl);
  toastEl.replaceChildren(h('span', {}, message),
    action ? h('button', { type: 'button', onclick: () => { hideToast(); action.run(); } }, action.label) : '');
  if (toastEl.matches(':popover-open')) toastEl.hidePopover();       // re-show, so it sits above anything opened since
  toastEl.showPopover();
  requestAnimationFrame(() => toastEl.classList.add('show'));
  toastTimer = setTimeout(hideToast, action ? 5000 : 3500);
}
function hideToast() {
  clearTimeout(toastTimer);
  toastEl.classList.remove('show');
  toastTimer = setTimeout(() => { if (toastEl.matches(':popover-open')) toastEl.hidePopover(); }, 220);
}

// ------------------------------------------------------------------ signing in: email and password
// steps: 'signin', 'create' (a new account), 'forgot' (email a code) and 'reset' (the code, and a new password)
function showSignIn(step = 'signin', email = '', note = '') {
  document.querySelectorAll('dialog').forEach(d => d.close());
  view = 'signin'; home = null; doneView = null; nav = null; cards.clear(); state.email = null; state.sortedOn = null;
  const msg = h('p', { class: 'form-msg', role: 'alert' }, note);
  const brand = h('div', { class: 'brand' }, logo('h1'));   // the logo carries the strapline
  const emailField = h('input', { class: 'field', type: 'email', name: 'email', autocomplete: 'username', inputmode: 'email', autocapitalize: 'off',
    spellcheck: 'false', required: true, placeholder: 'Email address', 'aria-label': 'Email address' });
  emailField.value = email;
  const password = (fresh, label) => h('input', { class: 'field', type: 'password', name: fresh ? 'new-password' : 'password',
    autocomplete: fresh ? 'new-password' : 'current-password', required: true, minlength: fresh ? 8 : null, placeholder: label, 'aria-label': label });
  const go = (label, to) => h('button', { class: 'link', type: 'button', onclick: () => showSignIn(to, emailField.value.trim()) }, label);
  // a form whose button is disabled while it works, and which shows what went wrong
  const form = (button, run, ...fields) => h('form', { class: 'signin-form', onsubmit: async e => {
    e.preventDefault(); msg.textContent = ''; button.disabled = true;
    try { await run(); }
    catch (err) {
      if (err.quiet) return;
      if (err.code === 'no-password') return showSignIn('forgot', emailField.value.trim(), err.message);
      msg.textContent = err.message; button.disabled = false;
    }
  } }, ...fields, button, msg);
  let body, first;

  if (step === 'signin') {
    const pw = password(false, 'Password');
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in');
    body = [form(button, async () => { await api('POST', '/api/login', { email: emailField.value, password: pw.value }); await load(); }, emailField, pw),
      h('div', { class: 'form-links' }, go('Forgot your password?', 'forgot'), go('New here? Make an account', 'create'))];
    first = email ? pw : emailField;
  } else if (step === 'create') {
    const pw = password(true, 'Password (at least 8 characters)');
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Create account');
    body = [form(button, async () => { await api('POST', '/api/signup', { email: emailField.value, password: pw.value }); await load(); }, emailField, pw),
      h('div', { class: 'form-links' }, go('Already have an account? Sign in', 'signin'))];
    first = email ? pw : emailField;
  } else if (step === 'forgot') {
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Email me a code');
    body = [h('p', { class: 'hint' }, 'No worries. We’ll email you a code to set a new one.'),
      form(button, async () => { await api('POST', '/api/login/start', { email: emailField.value }); showSignIn('reset', emailField.value.trim().toLowerCase()); }, emailField),
      h('div', { class: 'form-links' }, go('Back to sign in', 'signin'))];
    first = emailField;
  } else {
    const code = h('input', { class: 'field code', name: 'code', autocomplete: 'one-time-code', inputmode: 'numeric', maxlength: 6, required: true,
      placeholder: '······', 'aria-label': 'The 6-digit code from the email' });
    const pw = password(true, 'New password');
    code.addEventListener('input', () => { code.value = code.value.replace(/\D/g, '').slice(0, 6); if (code.value.length === 6) pw.focus(); });
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Set password and sign in');
    const again = h('button', { class: 'link', type: 'button', disabled: true, onclick: async () => {
      again.disabled = true; msg.textContent = '';
      try { await api('POST', '/api/login/start', { email }); toast('New code sent'); setTimeout(() => { again.disabled = false; }, 30e3); }
      catch (err) { msg.textContent = err.message; again.disabled = false; }
    } }, 'Send a new code');
    setTimeout(() => { again.disabled = false; }, 30e3);
    body = [h('p', { class: 'hint' }, 'Check your email: we’ve sent a 6-digit code to ', h('strong', {}, email), '. Enter it, then choose a new password (at least 8 characters).'),
      form(button, async () => { await api('POST', '/api/login/verify', { email, code: code.value, password: pw.value }); await load(); }, code, pw),
      h('div', { class: 'form-links' }, again, go('Back to sign in', 'signin'))];
    first = code;
  }
  app.className = '';
  app.replaceChildren(h('section', { class: 'signin' }, brand, ...body));
  first.focus();
}

// Signed in: set a password (an account made before passwords) or change it. From the ••• menu.
function openPassword() {
  const had = state.hasPassword;
  const pw = h('input', { class: 'field', type: 'password', name: 'new-password', autocomplete: 'new-password', required: true, minlength: 8,
    placeholder: 'New password', 'aria-label': 'New password, at least 8 characters' });
  const msg = h('p', { class: 'form-msg', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save password');
  const d = upSheet('password-sheet', h('form', { class: 'password-form', onsubmit: async e => {
    e.preventDefault(); msg.textContent = ''; save.disabled = true;
    try {
      await api('POST', '/api/password', { password: pw.value });
      state.hasPassword = true;
      d.close(); toast('Password saved');
    } catch (err) { if (!err.quiet) msg.textContent = err.message; save.disabled = false; }
  } }, h('h2', {}, had ? 'Change password' : 'Set a password'),
    h('p', { class: 'hint' }, had ? 'Choose a new password for ' : 'Then you can sign in on any device with ', h('strong', {}, state.email),
      had ? '. Use at least 8 characters.' : ' and this password. Use at least 8 characters.'),
    h('input', { type: 'email', name: 'email', autocomplete: 'username', value: state.email, hidden: true, readonly: true }), pw, msg,
    h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', onclick: () => d.close() }, 'Cancel'), save)));
  pw.focus();
}

async function signOut() {
  try { await api('POST', '/api/logout'); } catch { /* signed out here regardless */ }
  showSignIn();
}

// ------------------------------------------------------------------ start, and keep up with the day
async function start() {
  try { await load(); }
  catch (e) {
    if (e.quiet) return;
    app.replaceChildren(h('section', { class: 'signin' }, h('div', { class: 'empty' }, h('h2', {}, 'Can’t open Doable'), h('p', {}, e.message),
      h('button', { class: 'btn primary', type: 'button', onclick: start }, 'Try again'))));
  }
}
// Coming back to the app, or a new day while it's open: fetch afresh (yesterday's leftover cards go back on the pile,
// and a new day opens on the first screen).
function refresh() { if ((view === 'home' || view === 'pick' || view === 'done') && !document.hidden && !document.querySelector('dialog[open]')) reload(); }
document.addEventListener('visibilitychange', refresh);
setInterval(() => { if (state.loadedOn !== dateKey()) refresh(); }, 60e3);
start();
