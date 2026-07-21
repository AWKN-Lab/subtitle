// 测试文件系统持久化功能
const { invoke } = require('@tauri-apps/api/core');
const fs = require('fs');

async function testFilePersistence() {
  try {
    console.log('测试文件系统持久化功能...');
    
    // 1. 读取测试数据
    const testData = JSON.parse(fs.readFileSync('./test-project.json', 'utf8'));
    
    // 2. 测试保存项目
    console.log('\n1. 测试保存项目...');
    const saveResult = await invoke('save_project_to_file', {
      projectId: testData.projectId,
      videoPath: testData.sourceVideoPath,
      projectData: JSON.stringify(testData)
    });
    console.log('保存成功:', saveResult);
    
    // 3. 测试加载项目
    console.log('\n2. 测试加载项目...');
    const loadResult = await invoke('load_project_from_file', {
      projectId: testData.projectId,
      videoPath: testData.sourceVideoPath
    });
    console.log('加载成功:', JSON.parse(loadResult).projectId);
    
    // 4. 测试列出项目
    console.log('\n3. 测试列出项目...');
    const listResult = await invoke('list_saved_projects', {
      videoPath: testData.sourceVideoPath
    });
    console.log('项目列表:', listResult);
    
    console.log('\n✅ 所有测试通过！');
    
  } catch (error) {
    console.error('测试失败:', error);
  }
}

testFilePersistence();