// 检查浏览器localStorage中的项目数据
// 此脚本需要在浏览器控制台中运行

// 列出所有项目
function listProjects() {
  const projects = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith('project_')) {
      const projectId = key.replace('project_', '');
      try {
        const projectData = JSON.parse(localStorage.getItem(key));
        projects.push({
          projectId,
          projectName: projectData.projectName || projectId,
          subtitlesCount: projectData.subtitles?.length || 0,
          savedAt: projectData.savedAt || 'Unknown',
          hasSubtitles: projectData.subtitles && projectData.subtitles.length > 0
        });
      } catch (error) {
        console.error(`项目 ${projectId} 解析失败:`, error);
      }
    }
  }
  
  console.log('=== 项目数据列表 ===');
  if (projects.length === 0) {
    console.log('❌ 没有找到任何项目数据');
  } else {
    projects.forEach(project => {
      const status = project.hasSubtitles ? '✅' : '⚠️';
      console.log(`${status} ${project.projectId}: ${project.projectName} (${project.subtitlesCount} 条字幕) - ${project.savedAt}`);
    });
    console.log(`共 ${projects.length} 个项目`);
  }
  
  return projects;
}

// 检查特定项目
function checkProject(projectId) {
  const key = `project_${projectId}`;
  const projectData = localStorage.getItem(key);
  
  if (!projectData) {
    console.log(`❌ 项目 ${projectId} 不存在`);
    return null;
  }
  
  try {
    const data = JSON.parse(projectData);
    console.log(`=== 项目 ${projectId} 详情 ===`);
    console.log('项目名称:', data.projectName);
    console.log('保存时间:', data.savedAt);
    console.log('字幕数量:', data.subtitles?.length || 0);
    console.log('是否有字幕:', data.subtitles && data.subtitles.length > 0);
    if (data.subtitles && data.subtitles.length > 0) {
      console.log('前3条字幕:', data.subtitles.slice(0, 3).map(sub => sub.sourceText || sub.text));
    }
    return data;
  } catch (error) {
    console.error(`项目 ${projectId} 解析失败:`, error);
    return null;
  }
}

// 检查localStorage使用情况
function checkStorageUsage() {
  let totalSize = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    const value = localStorage.getItem(key);
    totalSize += (key.length + value.length) * 2; // 粗略计算UTF-16编码大小
  }
  
  const totalSizeKB = (totalSize / 1024).toFixed(2);
  const totalSizeMB = (totalSize / (1024 * 1024)).toFixed(2);
  
  console.log('=== localStorage 使用情况 ===');
  console.log(`总键值对数量: ${localStorage.length}`);
  console.log(`总大小: ${totalSizeKB} KB (${totalSizeMB} MB)`);
  console.log(`浏览器限制: 通常为 5 MB`);
  
  return {
    count: localStorage.length,
    sizeKB: totalSizeKB,
    sizeMB: totalSizeMB
  };
}

// 运行所有检查
function runAllChecks() {
  console.log('🔍 开始检查项目数据...');
  console.log('====================================');
  
  const projects = listProjects();
  console.log('====================================');
  
  checkStorageUsage();
  console.log('====================================');
  
  // 检查默认项目
  if (localStorage.getItem('project_default')) {
    console.log('\n=== 检查默认项目 ===');
    checkProject('default');
  } else {
    console.log('\n=== 默认项目 ===');
    console.log('❌ 默认项目不存在');
  }
  
  console.log('====================================');
  console.log('✅ 检查完成!');
}

// 导出函数供控制台使用
window.checkProjects = runAllChecks;
window.listProjects = listProjects;
window.checkProject = checkProject;
window.checkStorage = checkStorageUsage;

console.log('📋 项目数据检查工具已加载');
console.log('请在控制台中运行以下命令:');
console.log('- checkProjects() - 运行完整检查');
console.log('- listProjects() - 列出所有项目');
console.log('- checkProject("projectId") - 检查特定项目');
console.log('- checkStorage() - 检查存储使用情况');