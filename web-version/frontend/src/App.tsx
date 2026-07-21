import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import Login from './pages/Login'
import Register from './pages/Register'
import Home from './pages/Home'
import ChatPage from './pages/ChatPage'
import Workspace from './pages/Workspace'
import Tasks from './pages/Tasks'
import OneClickPage from './pages/OneClickPage'
import QualityReportPage from './pages/QualityReportPage'
import SettingsPage from './pages/SettingsPage'
import LoginModal from './components/LoginModal'

function App() {
  return (
    <BrowserRouter basename="/subtitle">
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/" element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="chat/:chatId" element={<ChatPage />} />
          <Route path="workspace/:fileId" element={<Workspace />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="one-click" element={<OneClickPage />} />
          <Route path="quality" element={<QualityReportPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <LoginModal />
    </BrowserRouter>
  )
}

export default App
