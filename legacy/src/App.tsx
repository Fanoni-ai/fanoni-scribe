import './tokens.css';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Hub } from './pages/Hub';
import { MobilePage } from './pages/MobilePage';
import { WebPage } from './pages/WebPage';
import { RecordingPage } from './pages/RecordingPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Hub />} />
        <Route path="/mobile" element={<MobilePage />} />
        <Route path="/web" element={<WebPage />} />
        <Route path="/recording" element={<RecordingPage />} />
        <Route path="/design-system" element={<Hub />} />
      </Routes>
    </BrowserRouter>
  );
}
