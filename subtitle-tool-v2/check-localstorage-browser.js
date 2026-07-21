// 检查实际的localStorage数据
// 运行方式：在浏览器控制台中执行

// 检查localStorage中的项目数据
function checkLocalStorageProjects() {
  console.log('=== 检查 localStorage 项目数据 ===');
  
  // 列出所有以 project_ 开头的键
  const projectKeys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith('project_')) {
      projectKeys.push(key);
    }
  }
  
  console.log(`找到 ${projectKeys.length} 个项目:`);
  
  projectKeys.forEach(key => {
    try {
      const projectData = JSON.parse(localStorage.getItem(key));
      console.log(`\n--- ${key} ---`);
      console.log('项目名称:', projectData.projectName || '未设置');
      console.log('保存时间:', projectData.savedAt || '未设置');
      console.log('字幕数量:', projectData.subtitles?.length || 0);
      console.log('是否有字幕:', projectData.subtitles && projectData.subtitles.length > 0);
      if (projectData.subtitles && projectData.subtitles.length > 0) {
        console.log('前2条字幕:', projectData.subtitles.slice(0, 2).map(sub => sub.sourceText || sub.text || '无文本'));
      }
    } catch (error) {
      console.error(`解析 ${key} 失败:`, error);
    }
  });
  
  if (projectKeys.length === 0) {
    console.log('❌ 没有找到项目数据');
  }
  
  // 检查recentTasks
  console.log('\n=== 检查最近任务 ===');
  try {
    const recentTasks = JSON.parse(localStorage.getItem('recentTasks') || '[]');
    console.log(`最近任务数量: ${recentTasks.length}`);
    recentTasks.forEach((task, index) => {
      console.log(`${index + 1}. ${task.videoName} (${task.id}) - ${new Date(task.createdAt).toLocaleString()}`);
    });
  } catch (error) {
    console.error('解析最近任务失败:', error);
  }
  
  // 检查localStorage使用情况
  console.log('\n=== localStorage 使用情况 ===');
  let totalSize = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    const value = localStorage.getItem(key);
    totalSize += (key.length + (value ? value.length : 0)) * 2;
  }
  console.log(`总键值对: ${localStorage.length}`);
  console.log(`总大小: ${(totalSize / 1024).toFixed(2)} KB`);
  console.log(`浏览器限制: 通常为 5 MB`);
  
  return {
    projectKeys,
    totalSize
  };
}

// 测试保存功能
function testSaveProject() {
  console.log('=== 测试保存项目 ===');
  
  const testProject = {
    projectId: 'test-project-' + Date.now(),
    projectName: '测试项目',
    videoUrl: 'test-video.mp4',
    subtitles: [
      { id: 1, startTime: 0, endTime: 1, sourceText: '测试字幕1', translatedText: 'Test subtitle 1' },
      { id: 2, startTime: 1, endTime: 2, sourceText: '测试字幕2', translatedText: 'Test subtitle 2' }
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
    audioPath: 'test-audio.mp3',
    logoOverlay: {
      enabled: false,
      x: 5,
      y: 5,
      width: 15,
      height: 10,
      opacity: 1
    }
  };
  
  const projectData = {
    projectId: testProject.projectId,
    ...testProject,
    savedAt: new Date().toISOString()
  };
  
  try {
    localStorage.setItem(`project_${testProject.projectId}`, JSON.stringify(projectData));
    console.log(`✅ 保存测试项目成功: project_${testProject.projectId}`);
    
    // 验证保存
    const savedData = localStorage.getItem(`project_${testProject.projectId}`);
    if (savedData) {
      const parsedData = JSON.parse(savedData);
      console.log(`✅ 验证保存成功，字幕数量: ${parsedData.subtitles?.length || 0}`);
    } else {
      console.log('❌ 验证保存失败，数据不存在');
    }
  } catch (error) {
    console.error('❌ 保存测试项目失败:', error);
  }
  
  return testProject.projectId;
}

// 运行所有检查
function runAllChecks() {
  console.log('🔍 开始检查 localStorage 数据...');
  console.log('====================================');
  
  const result = checkLocalStorageProjects();
  console.log('====================================');
  
  const testProjectId = testSaveProject();
  console.log('====================================');
  
  console.log('✅ 检查完成!');
  
  return {
    ...result,
    testProjectId
  };
}

// 导出函数供控制台使用
window.checkLocalStorage = checkLocalStorageProjects;
window.testSaveProject = testSaveProject;
window.runAllChecks = runAllChecks;

console.log('📋 localStorage 检查工具已加载');
console.log('请在控制台中运行以下命令:');
console.log('- runAllChecks() - 运行完整检查');
console.log('- checkLocalStorage() - 检查项目数据');
console.log('- testSaveProject() - 测试保存功能');