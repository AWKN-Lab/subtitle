const { invoke } = require('@tauri-apps/api');

async function testFilePersistence() {
  try {
    console.log('测试文件系统持久化功能...');
    
    // 测试数据
    const testData = {
      projectId: 'test_123',
      videoName: '测试视频.mp4',
      videoUrl: 'http://localhost:19003/uploads/test.mp4',
      sourceVideoPath: 'C:\\Users\\10919\\Desktop\\AI\\视频字幕\\subtitle-tool-v2\\test.mp4',
      audioPath: 'C:\\Users\\10919\\Desktop\\AI\\视频字幕\\subtitle-tool-v2\\uploads\\audio_123.wav',
      subtitles: [{"id":"1","start":"0.0","end":"2.0","text":"Hello world","translatedText":"你好世界"}],
      transcriptStatus: 'completed',
      translationStatus: 'completed',
      targetLanguage: 'zh',
      subtitleStyle: {"fontSize":20,"color":"#FFFFFF","backgroundColor":"rgba(0,0,0,0.7)","position":"bottom","maxLines":2,"positionOffsetY":0,"positionOffsetX":0,"lineMode":"single"},
      logoOverlay: {"enabled":false,"x":5,"y":5,"width":15,"height":10,"opacity":1},
      savedAt: new Date().toISOString()
    };
    
    // 测试保存项目
    console.log('\n1. 测试保存项目...');
    const saveResult = await invoke('save_project_to_file', {
      projectId: testData.projectId,
      videoPath: testData.sourceVideoPath,
      projectData: JSON.stringify(testData)
    });
    console.log('保存成功:', saveResult);
    
    // 测试加载项目
    console.log('\n2. 测试加载项目...');
    const loadResult = await invoke('load_project_from_file', {
      projectId: testData.projectId,
      videoPath: testData.sourceVideoPath
    });
    console.log('加载成功:', JSON.parse(loadResult).projectId);
    
    // 测试列出项目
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