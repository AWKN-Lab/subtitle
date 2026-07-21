// 检查localStorage中的项目数据
const fs = require('fs');
const path = require('path');

// 模拟localStorage
class LocalStorage {
  constructor() {
    this.data = {};
  }

  getItem(key) {
    return this.data[key] || null;
  }

  setItem(key, value) {
    this.data[key] = value;
  }

  removeItem(key) {
    delete this.data[key];
  }

  clear() {
    this.data = {};
  }

  get length() {
    return Object.keys(this.data).length;
  }

  key(index) {
    return Object.keys(this.data)[index] || null;
  }
}

// 全局localStorage
global.localStorage = new LocalStorage();

// 模拟项目数据
const project1 = {
  projectId: 'proj-1',
  projectName: '项目1',
  videoUrl: 'video1.mp4',
  subtitles: [
    { id: 1, startTime: 0, endTime: 1, sourceText: '这是项目1的第一条字幕', translatedText: 'This is the first subtitle of project 1' },
    { id: 2, startTime: 1, endTime: 2, sourceText: '这是项目1的第二条字幕', translatedText: 'This is the second subtitle of project 1' }
  ],
  transcriptStatus: 'done',
  translationStatus: 'done',
  targetLanguage: 'en',
  subtitleStyle: {
    fontSize: 20,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    position: 'bottom',
    maxLines: 2,
    positionOffsetY: 0,
    positionOffsetX: 0,
    lineMode: 'single'
  },
  audioPath: 'audio1.mp3',
  logoOverlay: {
    enabled: false,
    x: 5,
    y: 5,
    width: 15,
    height: 10,
    opacity: 1
  }
};

const project2 = {
  projectId: 'proj-2',
  projectName: '项目2',
  videoUrl: 'video2.mp4',
  subtitles: [
    { id: 1, startTime: 0, endTime: 1, sourceText: '这是项目2的第一条字幕', translatedText: 'This is the first subtitle of project 2' },
    { id: 2, startTime: 1, endTime: 2, sourceText: '这是项目2的第二条字幕', translatedText: 'This is the second subtitle of project 2' },
    { id: 3, startTime: 2, endTime: 3, sourceText: '这是项目2的第三条字幕', translatedText: 'This is the third subtitle of project 2' }
  ],
  transcriptStatus: 'done',
  translationStatus: 'done',
  targetLanguage: 'en',
  subtitleStyle: {
    fontSize: 20,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    position: 'bottom',
    maxLines: 2,
    positionOffsetY: 0,
    positionOffsetX: 0,
    lineMode: 'single'
  },
  audioPath: 'audio2.mp3',
  logoOverlay: {
    enabled: false,
    x: 5,
    y: 5,
    width: 15,
    height: 10,
    opacity: 1
  }
};

// 保存项目数据
function saveProject(project) {
  const projectData = {
    projectId: project.projectId,
    ...project,
    savedAt: new Date().toISOString()
  };
  localStorage.setItem(`project_${project.projectId}`, JSON.stringify(projectData));
  console.log(`[保存] 项目 ${project.projectId} 已保存，${project.subtitles.length} 条字幕`);
}

// 恢复项目数据
function restoreProject(projectId) {
  const savedProject = localStorage.getItem(`project_${projectId}`);
  if (!savedProject) {
    console.log(`[恢复] 项目 ${projectId} 不存在`);
    return null;
  }
  try {
    const projectData = JSON.parse(savedProject);
    console.log(`[恢复] 项目 ${projectId} 已恢复，${projectData.subtitles?.length || 0} 条字幕`);
    return projectData;
  } catch (error) {
    console.error(`[恢复] 项目 ${projectId} 恢复失败:`, error);
    return null;
  }
}

// 列出所有项目
function listProjects() {
  const projects = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith('project_')) {
      const projectId = key.replace('project_', '');
      const projectData = JSON.parse(localStorage.getItem(key));
      projects.push({
        projectId,
        projectName: projectData.projectName,
        subtitlesCount: projectData.subtitles?.length || 0,
        savedAt: projectData.savedAt
      });
    }
  }
  console.log('=== 项目列表 ===');
  projects.forEach(project => {
    console.log(`${project.projectId}: ${project.projectName} (${project.subtitlesCount} 条字幕) - ${new Date(project.savedAt).toLocaleString()}`);
  });
  console.log(`共 ${projects.length} 个项目`);
  return projects;
}

// 测试
console.log('=== 测试项目数据隔离 ===');

// 保存项目1
saveProject(project1);

// 保存项目2
saveProject(project2);

// 列出所有项目
listProjects();

// 恢复项目1
const restoredProject1 = restoreProject('proj-1');
console.log('项目1字幕:', restoredProject1?.subtitles.map(sub => sub.sourceText));

// 恢复项目2
const restoredProject2 = restoreProject('proj-2');
console.log('项目2字幕:', restoredProject2?.subtitles.map(sub => sub.sourceText));

// 测试默认项目
const defaultProject = {
  projectId: 'default',
  projectName: '默认项目',
  videoUrl: '',
  subtitles: [],
  transcriptStatus: 'idle',
  translationStatus: 'idle',
  targetLanguage: 'zh',
  subtitleStyle: {
    fontSize: 20,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    position: 'bottom',
    maxLines: 2,
    positionOffsetY: 0,
    positionOffsetX: 0,
    lineMode: 'single'
  },
  audioPath: '',
  logoOverlay: {
    enabled: false,
    x: 5,
    y: 5,
    width: 15,
    height: 10,
    opacity: 1
  }
};

saveProject(defaultProject);
listProjects();

console.log('=== 测试完成 ===');