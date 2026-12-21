import React from 'react';
import * as ReactDOM from 'react-dom/client';
import * as Excalidraw from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';

window.ExcalidrawLib = { ...Excalidraw, React, ReactDOM };