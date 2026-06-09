/* The V2 design-pack modules (src/v2/proto/*.js) are the designer's code
 * verbatim: standalone scripts that read the `React` global and attach
 * their components to `window`. This shim publishes our bundled React as
 * that global. It MUST be imported before any proto module — V2App.tsx
 * lists it first, and bundlers preserve side-effect import order. */
import React from 'react';

(window as unknown as { React: typeof React }).React = React;
