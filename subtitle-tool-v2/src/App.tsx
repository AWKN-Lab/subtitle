import { BrowserRouter, Routes, Route } from "react-router-dom";
import React, { useEffect, useState } from "react";
import { isTauri } from "./bridge";
import HomePage from "./pages/Home.tsx";
import WorkspacePage from "./pages/Workspace.tsx";
import ExportResultPage from "./pages/ExportResult.tsx";
import QualityReportPage from "./pages/QualityReportPage.tsx";
import SettingsPage from "./pages/SettingsPage.tsx";
import UpdateModal, { VersionInfo } from "./components/UpdateModal.tsx";
import { FEATURE_FLAGS } from "./config/product";
import {
  checkLatestVersion,
  shouldRemindLater,
  setRemindLaterTime,
} from "./services/versionService";

const TemplateCalibrationPage = FEATURE_FLAGS.templateCalibration
  ? React.lazy(() => import("./pages/TemplateCalibration.tsx"))
  : null;
const BatchTaskPage = FEATURE_FLAGS.batchTasks
  ? React.lazy(() => import("./pages/BatchTaskPage.tsx"))
  : null;
const ProjectGroupPage = FEATURE_FLAGS.projectGroups
  ? React.lazy(() => import("./pages/ProjectGroupPage.tsx"))
  : null;
const OneClickPage = FEATURE_FLAGS.oneClick
  ? React.lazy(() => import("./pages/OneClickPage.tsx"))
  : null;
const LoginPage = !isTauri && FEATURE_FLAGS.webCommercial
  ? React.lazy(() => import("./pages/LoginPage.tsx"))
  : null;
const AdminPage = !isTauri && FEATURE_FLAGS.webCommercial
  ? React.lazy(() => import("./pages/AdminPage.tsx"))
  : null;

function lazyRoute(component: React.LazyExoticComponent<React.ComponentType> | null) {
  if (!component) return null;
  return <React.Suspense fallback={<div />}>{React.createElement(component)}</React.Suspense>;
}

function App() {
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const [versionInfo, setVersionInfo] = useState<VersionInfo | null>(null);

  useEffect(() => {
    const checkForUpdate = async () => {
      if (shouldRemindLater()) {
        return;
      }

      try {
        const response = await checkLatestVersion();

        if (response.needs_update && response.version_info) {
          setVersionInfo(response.version_info);
          setUpdateModalVisible(true);
        }
      } catch (error) {
        console.error("[版本检查] 检查更新失败:", error);
      }
    };

    checkForUpdate();
  }, []);

  const handleUpdate = () => {
    if (versionInfo?.download_url) {
      window.open(versionInfo.download_url, "_blank");
    }
    setUpdateModalVisible(false);
  };

  const handleRemindLater = () => {
    setRemindLaterTime();
    setUpdateModalVisible(false);
  };

  return (
    <>
      <BrowserRouter
        basename="/subtitle"
        future={{
          v7_startTransition: true,
          v7_relativeSplatPath: true,
        }}
      >
        <Routes>
          {LoginPage && <Route path="/login" element={lazyRoute(LoginPage)} />}
          {AdminPage && <Route path="/admin" element={lazyRoute(AdminPage)} />}
          <Route path="/" element={<HomePage />} />
          <Route path="/workspace/:projectId?" element={<WorkspacePage />} />
          <Route path="/export/:projectId" element={<ExportResultPage />} />
          {TemplateCalibrationPage && (
            <Route path="/template-calibration" element={lazyRoute(TemplateCalibrationPage)} />
          )}
          {BatchTaskPage && <Route path="/batch-task" element={lazyRoute(BatchTaskPage)} />}
          {ProjectGroupPage && (
            <Route path="/project-group" element={lazyRoute(ProjectGroupPage)} />
          )}
          <Route path="/quality-report" element={<QualityReportPage />} />
          {OneClickPage && <Route path="/one-click" element={lazyRoute(OneClickPage)} />}
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </BrowserRouter>

      <UpdateModal
        visible={updateModalVisible}
        versionInfo={versionInfo}
        onUpdate={handleUpdate}
        onRemindLater={handleRemindLater}
      />
    </>
  );
}

export default App;
