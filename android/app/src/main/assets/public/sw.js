/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "8fc26bc2b63c26673689243a24d27798"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a7529360381926db0cd3bfecf23de6ef"
  }, {
    "url": "pwa-192x192.png",
    "revision": "317985a0da3cee988e592e569f7b167f"
  }, {
    "url": "privacypolicy.html",
    "revision": "bffc1257a29aa2271d05d25fa4d0f442"
  }, {
    "url": "index.html",
    "revision": "85194627b5101a1af7f850c341abd559"
  }, {
    "url": "icon.svg",
    "revision": "f8680c498316df7976db437d9005cc04"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "c0e79e4e15b0436c00da6f97069419b2"
  }, {
    "url": "src/assets/images/storyboard_supplements_1798589472512.jpg",
    "revision": "9981b72555185f261a5bba4d6e84c470"
  }, {
    "url": "src/assets/images/storyboard_recovery_recap_1798589473138.jpg",
    "revision": "b84a86cb63e250094877418f9a1a5e76"
  }, {
    "url": "src/assets/images/storyboard_indian_food_1798589472230.jpg",
    "revision": "2e7ec25e72bcf30b6395a6bbcb59b67b"
  }, {
    "url": "src/assets/images/storyboard_exercise_lib_1798589470786.jpg",
    "revision": "2009da052c970b4e00bdc95fd08453f6"
  }, {
    "url": "src/assets/images/mockup_transform_screen_1798557366085.jpg",
    "revision": "43554a9e9fea42ec2fd46ba593aa6d87"
  }, {
    "url": "src/assets/images/mockup_train_screen_1798557362786.jpg",
    "revision": "e18f78f683cb68cce4090266c67c31a7"
  }, {
    "url": "src/assets/images/mockup_plate_calc_1798557363350.jpg",
    "revision": "83e432729b587dd7bbd24786e0d7acee"
  }, {
    "url": "src/assets/images/mockup_crew_screen_1798557361172.jpg",
    "revision": "7375e523a033b6b6d33f97166b3a8ffb"
  }, {
    "url": "src/assets/images/ironcrew_poster_texture_1798554706057.jpg",
    "revision": "c368e84e6c3b86da1e1ead1909b80ac8"
  }, {
    "url": "src/assets/images/ironcrew_hero_plates_1798554705232.jpg",
    "revision": "9e4e936166df0355515201343dc55f36"
  }, {
    "url": "assets/workbox-window.prod.es5-XocebZZQ.js",
    "revision": null
  }, {
    "url": "assets/web-WX0tG-jw.js",
    "revision": null
  }, {
    "url": "assets/web-IhdjhZ9r.js",
    "revision": null
  }, {
    "url": "assets/web-C50VAEVd.js",
    "revision": null
  }, {
    "url": "assets/web-By7gWo5s.js",
    "revision": null
  }, {
    "url": "assets/ironcrew_poster_texture_1798554706057-DGVzv2mP.jpg",
    "revision": null
  }, {
    "url": "assets/ironcrew_hero_plates_1798554705232-B5-IXjHK.jpg",
    "revision": null
  }, {
    "url": "assets/index-DqaQkdm8.css",
    "revision": null
  }, {
    "url": "assets/index-CyiseZ_U.js",
    "revision": null
  }, {
    "url": "assets/aistudio/image_86809eb0.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230_101449_eb4c4326.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230_092832_e19801f7.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261230_092228_94ec5496.jpg",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "c0e79e4e15b0436c00da6f97069419b2"
  }, {
    "url": "icon.svg",
    "revision": "f8680c498316df7976db437d9005cc04"
  }, {
    "url": "privacypolicy.html",
    "revision": "bffc1257a29aa2271d05d25fa4d0f442"
  }, {
    "url": "pwa-192x192.png",
    "revision": "317985a0da3cee988e592e569f7b167f"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a7529360381926db0cd3bfecf23de6ef"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "8fc26bc2b63c26673689243a24d27798"
  }, {
    "url": "manifest.webmanifest",
    "revision": "4cbabc7555ecbd331b07ae04b524d586"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
