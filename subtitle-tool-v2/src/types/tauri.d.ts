interface Window {
  __TAURI__?: any;
  electronAPI?: {
    dialog: {
      openFile: (options?: any) => Promise<{ canceled: boolean; filePaths: string[] }>;
      saveFile: (options?: any) => Promise<{ canceled: boolean; filePath: string }>;
    };
    app: {
      getPath: (name: string) => Promise<string>;
      getVersion: () => Promise<string>;
      getPlatform: () => string;
    };
    services: {
      getStatus: () => Promise<any>;
      restart: (serviceName: string) => Promise<any>;
    };
    menu: {
      onImportVideo: (callback: (...args: any[]) => void) => () => void;
      onExportSubtitle: (callback: (...args: any[]) => void) => () => void;
    };
    shell: {
      openExternal: (url: string) => Promise<void>;
    };
    clipboard: {
      writeText: (text: string) => Promise<void>;
      readText: () => string;
    };
    process: {
      isElectron: boolean;
      versions: NodeJS.ProcessVersions;
    };
  };
}
