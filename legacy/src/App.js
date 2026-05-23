import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import './tokens.css';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Hub } from './pages/Hub';
import { MobilePage } from './pages/MobilePage';
import { WebPage } from './pages/WebPage';
import { RecordingPage } from './pages/RecordingPage';
export function App() {
    return (_jsx(BrowserRouter, { children: _jsxs(Routes, { children: [_jsx(Route, { path: "/", element: _jsx(Hub, {}) }), _jsx(Route, { path: "/mobile", element: _jsx(MobilePage, {}) }), _jsx(Route, { path: "/web", element: _jsx(WebPage, {}) }), _jsx(Route, { path: "/recording", element: _jsx(RecordingPage, {}) }), _jsx(Route, { path: "/design-system", element: _jsx(Hub, {}) })] }) }));
}
