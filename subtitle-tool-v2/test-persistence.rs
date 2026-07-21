use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFileData {
    pub project_id: String,
    pub video_name: String,
    pub video_url: String,
    pub source_video_path: Option<String>,
    pub audio_path: Option<String>,
    pub subtitles: serde_json::Value,
    pub transcript_status: String,
    pub translation_status: String,
    pub target_language: String,
    pub subtitle_style: serde_json::Value,
    pub logo_overlay: serde_json::Value,
    pub saved_at: String,
}

fn main() {
    println!("测试文件系统持久化功能...");
    
    // 测试数据
    let test_data = ProjectFileData {
        project_id: "test_123".to_string(),
        video_name: "测试视频.mp4".to_string(),
        video_url: "http://localhost:19003/uploads/test.mp4".to_string(),
        source_video_path: Some("C:\\Users\\10919\\Desktop\\AI\\视频字幕\\subtitle-tool-v2\\test.mp4".to_string()),
        audio_path: Some("C:\\Users\\10919\\Desktop\\AI\\视频字幕\\subtitle-tool-v2\\uploads\\audio_123.wav".to_string()),
        subtitles: serde_json::json!([
            {"id": "1", "start": "0.0", "end": "2.0", "text": "Hello world", "translatedText": "你好世界"}
        ]),
        transcript_status: "completed".to_string(),
        translation_status: "completed".to_string(),
        target_language: "zh".to_string(),
        subtitle_style: serde_json::json!({
            "fontSize": 20,
            "color": "#FFFFFF",
            "backgroundColor": "rgba(0,0,0,0.7)",
            "position": "bottom",
            "maxLines": 2,
            "positionOffsetY": 0,
            "positionOffsetX": 0,
            "lineMode": "single"
        }),
        logo_overlay: serde_json::json!({
            "enabled": false,
            "x": 5,
            "y": 5,
            "width": 15,
            "height": 10,
            "opacity": 1
        }),
        saved_at: "2026-04-20T12:00:00.000Z".to_string(),
    };
    
    // 测试保存功能
    println!("\n1. 测试保存项目...");
    let project_data = serde_json::to_string(&test_data).unwrap();
    let video_path = test_data.source_video_path.as_ref().unwrap();
    
    // 确定存储目录：视频同目录的 .subtitle-tool 文件夹
    let video_dir = PathBuf::from(video_path);
    let base_dir = match video_dir.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.to_path_buf(),
        _ => std::env::current_dir().unwrap(),
    };
    let tool_dir = base_dir.join(".subtitle-tool");
    
    println!("存储目录: {:?}", tool_dir);
    
    // 创建目录（如果不存在）
    if !tool_dir.exists() {
        println!("创建目录...");
        match std::fs::create_dir_all(&tool_dir) {
            Ok(_) => println!("目录创建成功"),
            Err(e) => println!("创建目录失败: {}", e),
        }
    }
    
    // 生成文件名：{project_id}.json
    let file_path = tool_dir.join(format!("{}.json", test_data.project_id));
    println!("文件路径: {:?}", file_path);
    
    // 写入文件
    match std::fs::File::create(&file_path) {
        Ok(mut file) => {
            match std::io::Write::write_all(&mut file, project_data.as_bytes()) {
                Ok(_) => println!("文件写入成功"),
                Err(e) => println!("文件写入失败: {}", e),
            }
        },
        Err(e) => println!("创建文件失败: {}", e),
    }
    
    // 测试加载功能
    println!("\n2. 测试加载项目...");
    match fs::read_to_string(&file_path) {
        Ok(content) => {
            println!("文件读取成功");
            match serde_json::from_str::<ProjectFileData>(&content) {
                Ok(data) => println!("解析成功: {:?}", data.project_id),
                Err(e) => println!("解析失败: {}", e),
            }
        },
        Err(e) => println!("文件读取失败: {}", e),
    }
    
    // 测试列出项目
    println!("\n3. 测试列出项目...");
    if tool_dir.exists() {
        match fs::read_dir(&tool_dir) {
            Ok(entries) => {
                let mut project_ids = vec![];
                for entry in entries {
                    if let Ok(entry) = entry {
                        let path = entry.path();
                        if path.is_file() {
                            if let Some(filename) = path.file_name() {
                                if let Some(filename_str) = filename.to_str() {
                                    if filename_str.ends_with(".json") {
                                        let project_id = filename_str.replace(".json", "");
                                        project_ids.push(project_id);
                                    }
                                }
                            }
                        }
                    }
                }
                println!("项目列表: {:?}", project_ids);
            },
            Err(e) => println!("读取目录失败: {}", e),
        }
    } else {
        println!("目录不存在");
    }
    
    println!("\n测试完成！");
}