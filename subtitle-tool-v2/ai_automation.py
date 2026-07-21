"""
AI自动化操作引擎
提供自然语言指令解析、工作流编排、智能参数决策、任务调度监控
"""

import os
import re
import json
import uuid
import time
import asyncio
import aiohttp
import subprocess
from pathlib import Path
from typing import Optional, Dict, List, Any, Callable
from dataclasses import dataclass, field, asdict
from enum import Enum
from fastapi import FastAPI, HTTPException, BackgroundTasks, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
import logging

logger = logging.getLogger(__name__)

# ==================== 服务配置 ====================
# 各微服务地址（与主服务同主机时可直接访问）
WHISPER_API_URL = os.getenv("WHISPER_API_URL", "http://localhost:18080")
TRANSLATE_API_URL = os.getenv("TRANSLATE_API_URL", "http://localhost:19003")
BACKEND_API_URL = os.getenv("BACKEND_API_URL", "http://localhost:19002")
TTS_API_URL = os.getenv("TTS_API_URL", "http://localhost:19005")


# ==================== 数据模型 ====================

class TaskStatus(str, Enum):
    """任务状态枚举"""
    PENDING = "pending"           # 待处理
    RUNNING = "running"           # 进行中
    PAUSED = "paused"             # 已暂停
    COMPLETED = "completed"       # 已完成
    FAILED = "failed"             # 失败
    RETRYING = "retrying"         # 重试中


class InstructionType(str, Enum):
    """指令类型枚举"""
    TRANSCRIBE = "transcribe"     # 识别字幕
    TRANSLATE = "translate"       # 翻译字幕
    DUB = "dub"                   # 配音
    COMPOSE = "compose"           # 合成视频
    BATCH = "batch"               # 批量处理
    CUSTOM = "custom"             # 自定义工作流


@dataclass
class AutomationTask:
    """自动化任务"""
    task_id: str
    instruction: str              # 原始指令
    instruction_type: InstructionType
    params: Dict[str, Any]        # 解析后的参数
    workflow: List[Dict[str, Any]] # 工作流步骤
    status: TaskStatus = TaskStatus.PENDING
    progress: float = 0.0         # 进度 0-100
    current_step: int = 0         # 当前步骤索引
    result: Dict[str, Any] = field(default_factory=dict)
    error_message: str = ""
    created_at: float = field(default_factory=time.time)
    started_at: Optional[float] = None
    completed_at: Optional[float] = None
    retry_count: int = 0
    max_retries: int = 3


class NaturalLanguageRequest(BaseModel):
    """自然语言指令请求"""
    instruction: str = Field(..., min_length=1, max_length=1000, description="自然语言指令")
    video_path: Optional[str] = Field(None, description="视频文件路径")
    context: Optional[Dict[str, Any]] = Field(None, description="上下文信息")


class WorkflowRequest(BaseModel):
    """工作流执行请求"""
    workflow_id: Optional[str] = Field(None, description="预置工作流ID")
    workflow_definition: Optional[List[Dict[str, Any]]] = Field(None, description="自定义工作流定义")
    video_paths: List[str] = Field(..., min_length=1, description="视频文件路径列表")
    params: Optional[Dict[str, Any]] = Field(None, description="全局参数")


class TaskStatusResponse(BaseModel):
    """任务状态响应"""
    task_id: str
    status: str
    progress: float
    current_step: int
    total_steps: int
    current_step_name: str
    result: Optional[Dict[str, Any]]
    error_message: str
    created_at: float
    started_at: Optional[float]
    completed_at: Optional[float]


# ==================== 自然语言指令解析器 ====================

class InstructionParser:
    """自然语言指令解析器"""

    # 指令类型关键词映射
    TYPE_KEYWORDS = {
        InstructionType.TRANSCRIBE: [
            "识别", "转录", "生成字幕", "提取字幕", "转文字",
            "transcribe", "subtitle", "caption", "recognize"
        ],
        InstructionType.TRANSLATE: [
            "翻译", "转成", "转换为", "译成",
            "translate", "translation", "convert to"
        ],
        InstructionType.DUB: [
            "配音", "生成配音", "声音", "语音",
            "dub", "voiceover", "narrate", "speak"
        ],
        InstructionType.COMPOSE: [
            "合成", "合并", "生成视频", "烧录",
            "compose", "merge", "burn", "combine"
        ],
        InstructionType.BATCH: [
            "批量", "全部", "所有", "一键",
            "batch", "bulk", "all", "mass"
        ]
    }

    # 语言关键词映射
    LANGUAGE_MAP = {
        "中文": "zh", "汉语": "zh", "chinese": "zh", "zh": "zh",
        "英文": "en", "英语": "en", "english": "en", "en": "en",
        "日文": "ja", "日语": "ja", "japanese": "ja", "ja": "ja",
        "菲律宾语": "fil", "tagalog": "fil", "fil": "fil",
        "西班牙": "es", "es": "es", "阿拉伯": "ar", "ar": "ar"
    }

    # TTS引擎关键词映射
    ENGINE_MAP = {
        "edge": ["edge", "微软", "免费"],
        "piper": ["piper", "本地", "离线"],
        "gptsovits": ["gptsovits", "克隆", "声音克隆", "clone"],
        "minimax": ["minimax", "高品质", "商用"]
    }

    @classmethod
    def parse(cls, instruction: str) -> Dict[str, Any]:
        """
        解析自然语言指令

        参数:
            instruction: 用户输入的自然语言指令

        返回:
            解析结果字典，包含type、params等
        """
        instruction_lower = instruction.lower()
        result = {
            "type": None,
            "params": {},
            "confidence": 0.0
        }

        # 1. 识别指令类型
        result["type"] = cls._detect_type(instruction_lower)

        # 2. 提取源语言
        source_lang = cls._extract_source_language(instruction)
        if source_lang:
            result["params"]["source_language"] = source_lang

        # 3. 提取目标语言
        target_lang = cls._extract_target_language(instruction)
        if target_lang:
            result["params"]["target_language"] = target_lang

        # 4. 提取TTS引擎
        engine = cls._extract_engine(instruction_lower)
        if engine:
            result["params"]["engine"] = engine

        # 5. 提取声音/角色
        voice = cls._extract_voice(instruction)
        if voice:
            result["params"]["voice"] = voice

        # 6. 提取输出格式
        output_format = cls._extract_output_format(instruction_lower)
        if output_format:
            result["params"]["output_format"] = output_format

        # 7. 提取质量/速度偏好
        quality = cls._extract_quality_preference(instruction_lower)
        if quality:
            result["params"]["quality"] = quality

        # 8. 计算置信度
        result["confidence"] = cls._calculate_confidence(result, instruction)

        return result

    @classmethod
    def _detect_type(cls, instruction: str) -> InstructionType:
        """检测指令类型"""
        scores = {t: 0 for t in InstructionType}

        for inst_type, keywords in cls.TYPE_KEYWORDS.items():
            for keyword in keywords:
                if keyword in instruction:
                    scores[inst_type] += 1

        # 特殊规则：如果同时包含翻译和配音，判断为主要意图
        if scores[InstructionType.TRANSLATE] > 0 and scores[InstructionType.DUB] > 0:
            # 根据动词位置判断主要意图
            translate_pos = min(
                (instruction.find(k) for k in cls.TYPE_KEYWORDS[InstructionType.TRANSLATE] if k in instruction),
                default=999
            )
            dub_pos = min(
                (instruction.find(k) for k in cls.TYPE_KEYWORDS[InstructionType.DUB] if k in instruction),
                default=999
            )
            if translate_pos <= dub_pos:
                scores[InstructionType.TRANSLATE] += 1
            else:
                scores[InstructionType.DUB] += 1

        # 返回得分最高的类型，默认为TRANSCRIBE
        max_type = max(scores, key=scores.get)
        return max_type if scores[max_type] > 0 else InstructionType.TRANSCRIBE

    # 支持的语言名称集合（用于精确匹配）- 只保留中文名，避免短代码误匹配
    LANG_NAMES = {k for k in LANGUAGE_MAP.keys() if len(k) >= 2 and not k.isascii()}

    @classmethod
    def _extract_source_language(cls, instruction: str) -> Optional[str]:
        """提取源语言"""
        # 收集所有匹配到的语言名及其位置
        found = []
        for lang_name in cls.LANG_NAMES:
            pos = instruction.find(lang_name)
            if pos >= 0:
                found.append((pos, lang_name))

        if not found:
            return None

        # 按位置排序，第一个出现的语言作为源语言
        found.sort()
        return cls.LANGUAGE_MAP.get(found[0][1])

    @classmethod
    def _extract_target_language(cls, instruction: str) -> Optional[str]:
        """提取目标语言"""
        found = []
        for lang_name in cls.LANG_NAMES:
            pos = instruction.find(lang_name)
            if pos >= 0:
                found.append((pos, lang_name))

        if len(found) >= 2:
            # 按位置排序，第二个语言作为目标语言
            found.sort()
            return cls.LANGUAGE_MAP.get(found[1][1])
        elif len(found) == 1:
            # 只有一个语言且在翻译/配音上下文中，作为目标语言
            pos = found[0][0]
            context = instruction[max(0, pos - 5):pos]
            if any(k in context for k in ['翻译', '转成', '配', '生成']):
                return cls.LANGUAGE_MAP.get(found[0][1])

        return None

    @classmethod
    def _extract_engine(cls, instruction: str) -> Optional[str]:
        """提取TTS引擎偏好"""
        for engine, keywords in cls.ENGINE_MAP.items():
            for keyword in keywords:
                if keyword in instruction:
                    return engine
        return None

    @classmethod
    def _extract_voice(cls, instruction: str) -> Optional[str]:
        """提取声音/角色偏好"""
        # 匹配"用XX的声音"、"XX配音"等
        patterns = [
            r'用(\w+)的声音',
            r'(\w+)配音',
            r'(\w+)的声音',
            r'克隆(\w+)',
        ]
        for pattern in patterns:
            match = re.search(pattern, instruction)
            if match:
                return match.group(1)
        return None

    @classmethod
    def _extract_output_format(cls, instruction: str) -> Optional[str]:
        """提取输出格式"""
        formats = {
            "srt": ["srt"],
            "ass": ["ass", "ssa"],
            "vtt": ["vtt"],
            "txt": ["txt"],
            "mp4": ["mp4", "视频"],
            "mp3": ["mp3", "音频"],
            "wav": ["wav"],
        }
        for fmt, keywords in formats.items():
            for keyword in keywords:
                if keyword in instruction:
                    return fmt
        return None

    @classmethod
    def _extract_quality_preference(cls, instruction: str) -> Optional[str]:
        """提取质量/速度偏好"""
        if any(k in instruction for k in ["高质量", "高品质", "高清", "high quality"]):
            return "high"
        elif any(k in instruction for k in ["快速", "快", "速度", "quick", "fast"]):
            return "fast"
        elif any(k in instruction for k in ["便宜", "低成本", "省钱", "cheap"]):
            return "cheap"
        return None

    @classmethod
    def _calculate_confidence(cls, result: Dict, instruction: str) -> float:
        """计算解析置信度"""
        score = 0.0
        total_checks = 3

        # 类型识别成功
        if result["type"]:
            score += 0.4

        # 提取到至少一个参数
        if result["params"]:
            score += 0.3

        # 指令长度合理（不太短）
        if len(instruction) >= 10:
            score += 0.3

        return min(score, 1.0)


# ==================== 工作流引擎 ====================

class WorkflowEngine:
    """工作流引擎"""

    # 预置工作流模板
    TEMPLATES = {
        "subtitle_only": {
            "name": "仅生成字幕",
            "description": "识别视频语音并生成字幕文件",
            "steps": [
                {"action": "transcribe", "params": {}},
                {"action": "export", "params": {"format": "srt"}}
            ]
        },
        "translate_subtitle": {
            "name": "翻译字幕",
            "description": "识别字幕并翻译成目标语言",
            "steps": [
                {"action": "transcribe", "params": {}},
                {"action": "translate", "params": {}},
                {"action": "export", "params": {"format": "srt"}}
            ]
        },
        "full_dubbing": {
            "name": "完整配音",
            "description": "识别、翻译、配音、合成完整流程",
            "steps": [
                {"action": "transcribe", "params": {}},
                {"action": "translate", "params": {}},
                {"action": "dub", "params": {}},
                {"action": "compose", "params": {}}
            ]
        },
        "batch_localization": {
            "name": "批量本地化",
            "description": "批量处理多个视频的完整本地化",
            "steps": [
                {"action": "batch", "params": {"workflow": "full_dubbing"}}
            ]
        },
        "short_drama_export": {
            "name": "短剧出海",
            "description": "针对短剧出海的优化流程",
            "steps": [
                {"action": "transcribe", "params": {"speaker_diarization": True}},
                {"action": "translate", "params": {"context": "drama"}},
                {"action": "clone_voice", "params": {}},
                {"action": "dub", "params": {"engine": "gptsovits"}},
                {"action": "compose", "params": {"subtitle_style": "drama"}}
            ]
        }
    }

    @classmethod
    def get_template(cls, template_id: str) -> Optional[Dict[str, Any]]:
        """获取预置工作流模板"""
        return cls.TEMPLATES.get(template_id)

    @classmethod
    def list_templates(cls) -> List[Dict[str, Any]]:
        """列出所有预置模板"""
        return [
            {"id": k, "name": v["name"], "description": v["description"]}
            for k, v in cls.TEMPLATES.items()
        ]

    @classmethod
    def build_workflow(cls, instruction_result: Dict[str, Any], video_paths: List[str]) -> List[Dict[str, Any]]:
        """
        根据指令解析结果构建工作流

        参数:
            instruction_result: 指令解析结果
            video_paths: 视频路径列表

        返回:
            工作流步骤列表
        """
        inst_type = instruction_result.get("type", InstructionType.TRANSCRIBE)
        params = instruction_result.get("params", {})

        # 根据指令类型选择基础模板
        if inst_type == InstructionType.TRANSCRIBE:
            template = cls.TEMPLATES["subtitle_only"].copy()
        elif inst_type == InstructionType.TRANSLATE:
            template = cls.TEMPLATES["translate_subtitle"].copy()
        elif inst_type == InstructionType.DUB:
            template = cls.TEMPLATES["full_dubbing"].copy()
        elif inst_type == InstructionType.BATCH:
            template = cls.TEMPLATES["batch_localization"].copy()
        else:
            template = cls.TEMPLATES["full_dubbing"].copy()

        # 合并用户参数到工作流
        steps = template["steps"]
        for step in steps:
            step["params"].update(params)
            step["video_paths"] = video_paths

        return steps

    @classmethod
    def validate_workflow(cls, workflow: List[Dict[str, Any]]) -> bool:
        """验证工作流定义是否有效"""
        if not workflow:
            return False

        valid_actions = {"transcribe", "translate", "dub", "compose", "export", "clone_voice", "batch"}

        for i, step in enumerate(workflow):
            if "action" not in step:
                logger.error(f"工作流步骤 {i} 缺少 action 字段")
                return False
            if step["action"] not in valid_actions:
                logger.error(f"工作流步骤 {i} 的 action '{step['action']}' 无效")
                return False

        return True


# ==================== 智能参数决策 ====================

class SmartDecision:
    """智能参数决策模块"""

    # 内容类型到推荐语言的映射
    CONTENT_LANG_RECOMMENDATIONS = {
        "drama": ["en", "es", "ar", "id"],      # 短剧：英语、西语、阿语、印尼语
        "ecommerce": ["en", "es", "ar", "ja"],   # 电商：英语、西语、阿语、日语
        "education": ["en", "ja", "es"],         # 教育：英语、日语、西语
        "general": ["en", "es", "ja", "ar"]      # 通用：英语、西语、日语、阿语
    }

    # 质量偏好到引擎映射
    QUALITY_ENGINE_MAP = {
        "high": "gptsovits",      # 高质量：声音克隆
        "fast": "edge",           # 快速：Edge TTS
        "cheap": "edge",          # 低成本：Edge TTS
        "default": "edge"         # 默认：Edge TTS
    }

    @classmethod
    def auto_detect_language(cls, video_path: str) -> Optional[str]:
        """
        自动检测视频语言（基于文件名和元数据）

        参数:
            video_path: 视频文件路径

        返回:
            语言代码或None
        """
        path = Path(video_path)
        filename = path.stem.lower()

        # 基于文件名关键词检测
        lang_patterns = {
            "zh": ["中文", "chinese", "cn", "zh"],
            "en": ["english", "en", "eng"],
            "ja": ["日文", "日语", "japanese", "jp", "ja"],
            "fil": ["filipino", "tagalog", "tl", "fil"],
        }

        for lang, keywords in lang_patterns.items():
            for keyword in keywords:
                if keyword in filename:
                    return lang

        return None

    @classmethod
    def recommend_target_languages(cls, source_lang: str, content_type: str = "general") -> List[str]:
        """
        推荐翻译目标语言

        参数:
            source_lang: 源语言代码
            content_type: 内容类型 (drama/ecommerce/education/general)

        返回:
            推荐的目标语言列表
        """
        recommendations = cls.CONTENT_LANG_RECOMMENDATIONS.get(content_type, cls.CONTENT_LANG_RECOMMENDATIONS["general"])

        # 排除源语言
        recommendations = [lang for lang in recommendations if lang != source_lang]

        return recommendations

    @classmethod
    def select_tts_engine(cls, quality_preference: str = "default", has_voice_clone: bool = False) -> str:
        """
        选择最优TTS引擎

        参数:
            quality_preference: 质量偏好 (high/fast/cheap/default)
            has_voice_clone: 是否有声音克隆需求

        返回:
            引擎名称
        """
        if has_voice_clone and quality_preference == "high":
            return "gptsovits"

        return cls.QUALITY_ENGINE_MAP.get(quality_preference, "edge")

    @classmethod
    def auto_select_subtitle_style(cls, video_resolution: Optional[str] = None, content_type: str = "general") -> Dict[str, Any]:
        """
        自动选择字幕样式

        参数:
            video_resolution: 视频分辨率
            content_type: 内容类型

        返回:
            字幕样式配置
        """
        base_style = {
            "font_size": 24,
            "font_color": "#FFFFFF",
            "outline_color": "#000000",
            "outline_width": 2,
            "position": "bottom"
        }

        if content_type == "drama":
            base_style.update({
                "font_size": 28,
                "font_color": "#FFFF00",  # 黄色，短剧常用
                "outline_width": 3,
            })
        elif content_type == "ecommerce":
            base_style.update({
                "font_size": 22,
                "font_color": "#FFFFFF",
                "background_color": "#00000080",  # 半透明背景
            })

        # 根据分辨率调整字体大小
        if video_resolution:
            if "1080" in video_resolution:
                base_style["font_size"] = int(base_style["font_size"] * 1.5)
            elif "4k" in video_resolution.lower() or "2160" in video_resolution:
                base_style["font_size"] = int(base_style["font_size"] * 2)

        return base_style


# ==================== SSE连接管理器 ====================

class SseConnectionManager:
    """SSE连接管理器，管理每个task_id的asyncio.Queue客户端"""

    def __init__(self):
        self._clients: Dict[str, List[asyncio.Queue]] = {}
        self._heartbeat_task: Optional[asyncio.Task] = None
        self._running = False

    async def start(self):
        """启动心跳任务"""
        self._running = True
        self._heartbeat_task = asyncio.create_task(self._heartbeat_loop())
        logger.info("SSE连接管理器已启动")

    async def stop(self):
        """停止心跳任务并清理所有连接"""
        self._running = False
        if self._heartbeat_task:
            self._heartbeat_task.cancel()
            try:
                await self._heartbeat_task
            except asyncio.CancelledError:
                pass
        self._clients.clear()
        logger.info("SSE连接管理器已停止")

    def add_client(self, task_id: str) -> asyncio.Queue:
        """
        为指定任务添加SSE客户端

        参数:
            task_id: 任务ID

        返回:
            用于接收事件的asyncio.Queue
        """
        queue: asyncio.Queue = asyncio.Queue()
        if task_id not in self._clients:
            self._clients[task_id] = []
        self._clients[task_id].append(queue)
        logger.debug(f"SSE客户端已添加: task_id={task_id}, 当前客户端数={len(self._clients[task_id])}")
        return queue

    def remove_client(self, task_id: str, queue: asyncio.Queue):
        """
        移除指定任务的SSE客户端

        参数:
            task_id: 任务ID
            queue: 要移除的Queue实例
        """
        if task_id in self._clients:
            try:
                self._clients[task_id].remove(queue)
                logger.debug(f"SSE客户端已移除: task_id={task_id}")
                if not self._clients[task_id]:
                    del self._clients[task_id]
            except ValueError:
                pass

    async def publish(self, task_id: str, event_dict: Dict[str, Any]):
        """
        向指定任务的所有客户端发布事件

        参数:
            task_id: 任务ID
            event_dict: 事件数据字典
        """
        if task_id not in self._clients:
            return
        data = json.dumps(event_dict, ensure_ascii=False)
        message = f"data: {data}\n\n"
        dead_queues: List[asyncio.Queue] = []
        for queue in self._clients[task_id]:
            try:
                await queue.put(message)
            except Exception as e:
                logger.warning(f"向SSE客户端发送消息失败: {e}")
                dead_queues.append(queue)
        for queue in dead_queues:
            self.remove_client(task_id, queue)

    async def _heartbeat_loop(self):
        """心跳循环，每30秒向所有活跃队列发送SSE注释（heartbeat）"""
        while self._running:
            try:
                await asyncio.sleep(30)
                await self._send_heartbeat()
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"SSE心跳任务错误: {e}")

    async def _send_heartbeat(self):
        """向所有活跃客户端发送心跳注释"""
        heartbeat_message = ":\n\n"
        dead_tasks: List[tuple] = []
        for task_id, queues in list(self._clients.items()):
            for queue in queues:
                try:
                    await queue.put(heartbeat_message)
                except Exception as e:
                    logger.warning(f"SSE心跳发送失败: {e}")
                    dead_tasks.append((task_id, queue))
        for task_id, queue in dead_tasks:
            self.remove_client(task_id, queue)


# ==================== 任务调度器 ====================

class TaskScheduler:
    """任务调度器"""

    def __init__(self):
        self.tasks: Dict[str, AutomationTask] = {}
        self.task_queue: asyncio.Queue = asyncio.Queue()
        self.running = False
        self._worker_task: Optional[asyncio.Task] = None
        self._event_publishers: List[Callable] = []

    def register_event_publisher(self, publisher: Callable):
        """
        注册事件发布器

        参数:
            publisher: 发布器可调用对象，接收(task_id: str, event_dict: Dict[str, Any])
        """
        self._event_publishers.append(publisher)

    async def _notify_publishers(self, task: AutomationTask, event: str):
        """
        通知所有已注册的事件发布器

        参数:
            task: 当前任务实例
            event: 事件类型标识
        """
        event_dict = {
            "event": event,
            "task_id": task.task_id,
            "status": task.status.value,
            "progress": task.progress,
            "current_step": task.current_step,
            "total_steps": len(task.workflow),
            "error_message": task.error_message,
            "retry_count": task.retry_count,
        }
        for publisher in self._event_publishers:
            try:
                await publisher(task.task_id, event_dict)
            except Exception as e:
                logger.error(f"事件发布器通知失败: {e}")

    async def start(self):
        """启动调度器"""
        self.running = True
        self._worker_task = asyncio.create_task(self._worker())
        logger.info("任务调度器已启动")

    async def stop(self):
        """停止调度器"""
        self.running = False
        if self._worker_task:
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass
        logger.info("任务调度器已停止")

    async def _worker(self):
        """工作线程"""
        while self.running:
            try:
                task_id = await asyncio.wait_for(self.task_queue.get(), timeout=1.0)
                task = self.tasks.get(task_id)
                if task and task.status == TaskStatus.PENDING:
                    await self._execute_task(task)
            except asyncio.TimeoutError:
                continue
            except Exception as e:
                logger.error(f"工作线程错误: {e}")

    async def submit_task(self, instruction: str, video_paths: List[str], context: Optional[Dict] = None) -> str:
        """
        提交自动化任务

        参数:
            instruction: 自然语言指令
            video_paths: 视频路径列表
            context: 上下文信息

        返回:
            任务ID
        """
        # 解析指令
        parsed = InstructionParser.parse(instruction)

        # 构建工作流
        workflow = WorkflowEngine.build_workflow(parsed, video_paths)

        # 创建任务
        task_id = str(uuid.uuid4())
        task = AutomationTask(
            task_id=task_id,
            instruction=instruction,
            instruction_type=parsed["type"],
            params=parsed["params"],
            workflow=workflow
        )

        # 智能参数补充
        await self._enhance_params(task, context)

        self.tasks[task_id] = task
        await self.task_queue.put(task_id)

        logger.info(f"任务已提交: {task_id}, 类型: {task.instruction_type}")
        return task_id

    async def _enhance_params(self, task: AutomationTask, context: Optional[Dict]):
        """增强任务参数（智能决策）"""
        params = task.params

        # 自动检测语言
        if "source_language" not in params and task.workflow:
            video_paths = task.workflow[0].get("video_paths", [])
            if video_paths:
                detected = SmartDecision.auto_detect_language(video_paths[0])
                if detected:
                    params["source_language"] = detected

        # 推荐目标语言
        if "target_language" not in params and "source_language" in params:
            content_type = params.get("content_type", "general")
            recommendations = SmartDecision.recommend_target_languages(
                params["source_language"], content_type
            )
            if recommendations:
                params["target_language"] = recommendations[0]
                params["recommended_languages"] = recommendations

        # 选择TTS引擎
        if "engine" not in params:
            quality = params.get("quality", "default")
            has_clone = "voice" in params
            params["engine"] = SmartDecision.select_tts_engine(quality, has_clone)

    async def _execute_task(self, task: AutomationTask):
        """执行任务"""
        task.status = TaskStatus.RUNNING
        task.started_at = time.time()
        total_steps = len(task.workflow)
        await self._notify_publishers(task, "running")

        try:
            for i, step in enumerate(task.workflow):
                task.current_step = i
                task.progress = (i / total_steps) * 100
                await self._notify_publishers(task, "progress")

                # 执行步骤
                step_result = await self._execute_step(step, task)
                task.result[f"step_{i}"] = step_result
                task.current_step = i + 1
                await self._notify_publishers(task, "step")

                # 检查是否暂停
                if task.status == TaskStatus.PAUSED:
                    logger.info(f"任务已暂停: {task.task_id}")
                    await self._notify_publishers(task, "paused")
                    return

            task.status = TaskStatus.COMPLETED
            task.progress = 100.0
            task.completed_at = time.time()
            await self._notify_publishers(task, "completed")

        except Exception as e:
            logger.error(f"任务执行失败: {task.task_id}, 错误: {e}")

            if task.retry_count < task.max_retries:
                task.retry_count += 1
                task.status = TaskStatus.RETRYING
                task.error_message = str(e)
                await self._notify_publishers(task, "retry")
                await self.task_queue.put(task.task_id)  # 重新入队
            else:
                task.status = TaskStatus.FAILED
                task.error_message = str(e)
                task.completed_at = time.time()
                await self._notify_publishers(task, "failed")

    async def _execute_step(self, step: Dict[str, Any], task: AutomationTask) -> Dict[str, Any]:
        """执行单个步骤，调用现有微服务API"""
        action = step["action"]
        params = step.get("params", {})
        video_paths = step.get("video_paths", [])

        result = {
            "action": action,
            "status": "completed",
            "output": {}
        }

        try:
            if action == "transcribe":
                result["output"] = await self._call_transcribe(video_paths[0], params)
            elif action == "translate":
                result["output"] = await self._call_translate(task, params)
            elif action == "dub":
                result["output"] = await self._call_dub(task, params)
            elif action == "compose":
                result["output"] = await self._call_compose(video_paths[0], task, params)
            elif action == "export":
                result["output"] = await self._call_export(task, params)
            elif action == "clone_voice":
                result["output"] = await self._call_clone_voice(video_paths[0], params)
            elif action == "batch":
                result["output"] = await self._call_batch(task, params)
            else:
                result["status"] = "skipped"
                result["output"] = {"message": f"未知动作: {action}"}
        except Exception as e:
            logger.error(f"步骤执行失败 [{action}]: {e}")
            result["status"] = "failed"
            result["error"] = str(e)
            raise

        return result

    async def _call_transcribe(self, video_path: str, params: Dict[str, Any]) -> Dict[str, Any]:
        """调用Whisper API进行语音识别"""
        # 先提取音频
        audio_path = await self._extract_audio(video_path)

        # 调用whisper_api转写
        language = params.get("source_language")
        async with aiohttp.ClientSession() as session:
            data = aiohttp.FormData()
            data.add_field("audio", open(audio_path, "rb"), filename=os.path.basename(audio_path))
            if language:
                data.add_field("language", language)

            async with session.post(f"{WHISPER_API_URL}/transcribe", data=data, timeout=aiohttp.ClientTimeout(total=300)) as resp:
                if resp.status != 200:
                    text = await resp.text()
                    raise RuntimeError(f"转写失败: {resp.status} - {text}")
                data = await resp.json()
                return {"segments": data.get("segments", []), "audio_path": audio_path}

    async def _extract_audio(self, video_path: str) -> str:
        """从视频提取音频"""
        output_dir = Path(video_path).parent
        audio_path = output_dir / f"{Path(video_path).stem}_audio.wav"

        cmd = [
            "ffmpeg", "-y", "-i", video_path,
            "-vn", "-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1",
            str(audio_path)
        ]
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE
        )
        stdout, stderr = await proc.communicate()
        if proc.returncode != 0:
            raise RuntimeError(f"音频提取失败: {stderr.decode()}")

        return str(audio_path)

    async def _call_translate(self, task: AutomationTask, params: Dict[str, Any]) -> Dict[str, Any]:
        """调用翻译API翻译字幕"""
        # 从上一步结果获取字幕
        prev_result = self._get_previous_result(task, "transcribe")
        segments = prev_result.get("segments", []) if prev_result else []

        if not segments:
            return {"message": "无字幕可翻译", "segments": []}

        texts = [seg.get("text", "").strip() for seg in segments if seg.get("text", "").strip()]
        source_lang = params.get("source_language", "auto")
        target_lang = params.get("target_language", "en")

        async with aiohttp.ClientSession() as session:
            payload = {
                "texts": texts,
                "source_lang": source_lang,
                "target_lang": target_lang
            }
            async with session.post(f"{TRANSLATE_API_URL}/translate", json=payload, timeout=aiohttp.ClientTimeout(total=120)) as resp:
                if resp.status != 200:
                    text = await resp.text()
                    raise RuntimeError(f"翻译失败: {resp.status} - {text}")
                data = await resp.json()
                translations = data.get("translations", [])

                # 合并翻译结果到字幕段
                translated_segments = []
                for i, seg in enumerate(segments):
                    new_seg = dict(seg)
                    if i < len(translations):
                        new_seg["text"] = translations[i]
                        new_seg["translated"] = True
                    translated_segments.append(new_seg)

                return {"segments": translated_segments, "target_lang": target_lang}

    async def _call_dub(self, task: AutomationTask, params: Dict[str, Any]) -> Dict[str, Any]:
        """调用TTS API生成配音"""
        prev_result = self._get_previous_result(task, "translate") or self._get_previous_result(task, "transcribe")
        segments = prev_result.get("segments", []) if prev_result else []

        if not segments:
            return {"message": "无字幕可配音", "audio_files": []}

        engine = params.get("engine", "edge")
        voice = params.get("voice", "")
        target_lang = params.get("target_language", "en")

        audio_files = []
        async with aiohttp.ClientSession() as session:
            for i, seg in enumerate(segments):
                text = seg.get("text", "").strip()
                if not text:
                    continue

                payload = {
                    "text": text,
                    "engine": engine,
                    "voice": voice,
                    "language": target_lang,
                    "speed": 1.0
                }

                async with session.post(f"{TTS_API_URL}/synthesize", json=payload, timeout=aiohttp.ClientTimeout(total=60)) as resp:
                    if resp.status != 200:
                        logger.warning(f"TTS片段 {i} 失败: {resp.status}")
                        continue
                    data = await resp.json()
                    if data.get("audio_url"):
                        audio_files.append({
                            "index": i,
                            "audio_url": data["audio_url"],
                            "duration": data.get("duration", 0),
                            "text": text
                        })

        return {"audio_files": audio_files, "engine": engine}

    async def _call_compose(self, video_path: str, task: AutomationTask, params: Dict[str, Any]) -> Dict[str, Any]:
        """调用后端API合成视频"""
        # 获取字幕内容（优先翻译后的）
        subtitle_result = self._get_previous_result(task, "translate") or self._get_previous_result(task, "transcribe")
        segments = subtitle_result.get("segments", []) if subtitle_result else []

        # 生成SRT字幕内容
        srt_content = self._segments_to_srt(segments)

        # 获取配音文件
        dub_result = self._get_previous_result(task, "dub")
        audio_url = ""
        if dub_result and dub_result.get("audio_files"):
            # 合并配音音频
            audio_url = await self._merge_audio_files(dub_result["audio_files"], video_path)

        # 调用烧录字幕API
        output_path = params.get("output_path", "")
        if not output_path:
            stem = Path(video_path).stem
            output_path = str(Path(video_path).parent / f"{stem}_final.mp4")

        async with aiohttp.ClientSession() as session:
            payload = {
                "video_path": video_path,
                "subtitle_content": srt_content,
                "output_path": output_path
            }
            async with session.post(f"{BACKEND_API_URL}/api/burn-subtitles", json=payload, timeout=aiohttp.ClientTimeout(total=300)) as resp:
                if resp.status != 200:
                    text = await resp.text()
                    raise RuntimeError(f"视频合成失败: {resp.status} - {text}")
                data = await resp.json()
                return {
                    "output_path": data.get("output_path", output_path),
                    "subtitle_style": params.get("subtitle_style", "default")
                }

    async def _call_export(self, task: AutomationTask, params: Dict[str, Any]) -> Dict[str, Any]:
        """导出字幕文件"""
        subtitle_result = self._get_previous_result(task, "translate") or self._get_previous_result(task, "transcribe")
        segments = subtitle_result.get("segments", []) if subtitle_result else []

        fmt = params.get("output_format", "srt")
        if fmt == "srt":
            content = self._segments_to_srt(segments)
        elif fmt == "vtt":
            content = self._segments_to_vtt(segments)
        elif fmt == "txt":
            content = "\n".join(seg.get("text", "") for seg in segments)
        else:
            content = self._segments_to_srt(segments)

        return {"format": fmt, "content": content, "segment_count": len(segments)}

    async def _call_clone_voice(self, video_path: str, params: Dict[str, Any]) -> Dict[str, Any]:
        """调用声音克隆（暂返回提示，需要预先训练）"""
        return {"message": "声音克隆需要预先训练模型，请在TTS管理界面完成克隆后使用", "status": "skipped"}

    async def _call_batch(self, task: AutomationTask, params: Dict[str, Any]) -> Dict[str, Any]:
        """批量处理（递归执行子工作流）"""
        workflow_name = params.get("workflow", "full_dubbing")
        results = []
        # 批量处理已在工作流层面拆分，此处返回汇总
        return {"workflow": workflow_name, "results": results}

    def _get_previous_result(self, task: AutomationTask, action: str) -> Optional[Dict[str, Any]]:
        """获取指定动作的最近一步结果"""
        for i in range(task.current_step - 1, -1, -1):
            key = f"step_{i}"
            if key in task.result:
                step_result = task.result[key]
                if step_result.get("action") == action and "output" in step_result:
                    return step_result["output"]
        return None

    def _segments_to_srt(self, segments: List[Dict[str, Any]]) -> str:
        """将字幕段转换为SRT格式"""
        lines = []
        for i, seg in enumerate(segments, 1):
            start = self._format_time(seg.get("start", 0))
            end = self._format_time(seg.get("end", 0))
            text = seg.get("text", "").strip()
            lines.append(f"{i}\n{start} --> {end}\n{text}\n")
        return "\n".join(lines)

    def _segments_to_vtt(self, segments: List[Dict[str, Any]]) -> str:
        """将字幕段转换为VTT格式"""
        lines = ["WEBVTT\n"]
        for seg in segments:
            start = self._format_time(seg.get("start", 0), vtt=True)
            end = self._format_time(seg.get("end", 0), vtt=True)
            text = seg.get("text", "").strip()
            lines.append(f"{start} --> {end}\n{text}\n")
        return "\n".join(lines)

    def _format_time(self, seconds: float, vtt: bool = False) -> str:
        """格式化时间戳"""
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = int(seconds % 60)
        millis = int((seconds % 1) * 1000)
        if vtt:
            return f"{hours:02d}:{minutes:02d}:{secs:02d}.{millis:03d}"
        return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"

    async def _merge_audio_files(self, audio_files: List[Dict[str, Any]], video_path: str) -> str:
        """合并多个音频片段为单个文件"""
        if not audio_files:
            return ""

        output_dir = Path(video_path).parent
        merged_path = output_dir / f"{Path(video_path).stem}_dubbed.wav"

        # 使用ffmpeg concat合并
        concat_file = output_dir / f"concat_{uuid.uuid4().hex}.txt"
        with open(concat_file, "w", encoding="utf-8") as f:
            for af in audio_files:
                # 下载音频文件到本地
                local_path = output_dir / f"tts_{af['index']}.wav"
                # 简化处理：假设audio_url是本地路径
                f.write(f"file '{af.get('audio_url', '')}'\n")

        cmd = ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_file), "-c", "copy", str(merged_path)]
        proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        await proc.communicate()

        # 清理临时文件
        try:
            os.remove(concat_file)
        except:
            pass

        return str(merged_path)

    def get_task_status(self, task_id: str) -> Optional[TaskStatusResponse]:
        """获取任务状态"""
        task = self.tasks.get(task_id)
        if not task:
            return None

        current_step_name = ""
        if task.workflow and task.current_step < len(task.workflow):
            current_step_name = task.workflow[task.current_step].get("action", "")

        return TaskStatusResponse(
            task_id=task.task_id,
            status=task.status.value,
            progress=task.progress,
            current_step=task.current_step,
            total_steps=len(task.workflow),
            current_step_name=current_step_name,
            result=task.result if task.status in [TaskStatus.COMPLETED, TaskStatus.FAILED] else None,
            error_message=task.error_message,
            created_at=task.created_at,
            started_at=task.started_at,
            completed_at=task.completed_at
        )

    async def pause_task(self, task_id: str) -> bool:
        """暂停任务"""
        task = self.tasks.get(task_id)
        if task and task.status == TaskStatus.RUNNING:
            task.status = TaskStatus.PAUSED
            await self._notify_publishers(task, "paused")
            return True
        return False

    async def resume_task(self, task_id: str) -> bool:
        """恢复任务"""
        task = self.tasks.get(task_id)
        if task and task.status == TaskStatus.PAUSED:
            task.status = TaskStatus.PENDING
            asyncio.create_task(self.task_queue.put(task_id))
            await self._notify_publishers(task, "resumed")
            return True
        return False

    async def cancel_task(self, task_id: str) -> bool:
        """取消任务"""
        task = self.tasks.get(task_id)
        if task and task.status in [TaskStatus.PENDING, TaskStatus.RUNNING, TaskStatus.PAUSED]:
            task.status = TaskStatus.FAILED
            task.error_message = "用户取消"
            task.completed_at = time.time()
            await self._notify_publishers(task, "cancelled")
            return True
        return False

    def get_all_tasks(self) -> List[TaskStatusResponse]:
        """获取所有任务状态"""
        return [self.get_task_status(tid) for tid in self.tasks.keys()]


# ==================== 全局实例 ====================

# 全局任务调度器实例
scheduler = TaskScheduler()
sse_manager = SseConnectionManager()
scheduler.register_event_publisher(sse_manager.publish)


# ==================== FastAPI 路由 ====================

def register_routes(app: FastAPI):
    """注册AI自动化路由到FastAPI应用"""

    @app.post("/ai/automation/parse")
    async def parse_instruction(request: NaturalLanguageRequest):
        """解析自然语言指令"""
        result = InstructionParser.parse(request.instruction)
        return {
            "success": True,
            "parsed": result,
            "suggested_workflow": WorkflowEngine.build_workflow(result, [request.video_path] if request.video_path else [])
        }

    @app.post("/ai/automation/execute")
    async def execute_automation(request: NaturalLanguageRequest):
        """执行自动化任务"""
        if not request.video_path:
            raise HTTPException(status_code=400, detail="必须提供视频路径")

        task_id = await scheduler.submit_task(
            request.instruction,
            [request.video_path],
            request.context
        )
        return {"success": True, "task_id": task_id}

    @app.post("/ai/automation/workflow")
    async def execute_workflow(request: WorkflowRequest):
        """执行工作流"""
        workflow = None

        if request.workflow_id:
            template = WorkflowEngine.get_template(request.workflow_id)
            if not template:
                raise HTTPException(status_code=404, detail=f"工作流模板 '{request.workflow_id}' 不存在")
            workflow = template["steps"]
        elif request.workflow_definition:
            workflow = request.workflow_definition
        else:
            raise HTTPException(status_code=400, detail="必须提供 workflow_id 或 workflow_definition")

        if not WorkflowEngine.validate_workflow(workflow):
            raise HTTPException(status_code=400, detail="工作流定义无效")

        # 构建指令并提交
        instruction = f"执行工作流: {request.workflow_id or '自定义'}"
        task_id = await scheduler.submit_task(instruction, request.video_paths)

        # 更新任务工作流
        task = scheduler.tasks.get(task_id)
        if task:
            task.workflow = workflow
            if request.params:
                task.params.update(request.params)

        return {"success": True, "task_id": task_id}

    @app.get("/ai/automation/templates")
    async def list_templates():
        """获取预置工作流模板列表"""
        return {"success": True, "templates": WorkflowEngine.list_templates()}

    @app.get("/ai/automation/task/{task_id}")
    async def get_task_status(task_id: str):
        """获取任务状态"""
        status = scheduler.get_task_status(task_id)
        if not status:
            raise HTTPException(status_code=404, detail=f"任务 '{task_id}' 不存在")
        return {"success": True, "task": status}

    @app.get("/ai/automation/tasks")
    async def get_all_tasks():
        """获取所有任务"""
        tasks = scheduler.get_all_tasks()
        return {"success": True, "tasks": tasks}

    @app.get("/ai/automation/stream/{task_id}")
    async def stream_task(task_id: str, request: Request):
        """SSE实时任务进度流"""
        queue = sse_manager.add_client(task_id)

        async def event_generator():
            try:
                while True:
                    if await request.is_disconnected():
                        break
                    try:
                        message = await asyncio.wait_for(queue.get(), timeout=30.0)
                        yield message
                    except asyncio.TimeoutError:
                        yield ":\n\n"
            finally:
                sse_manager.remove_client(task_id, queue)

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
            }
        )

    @app.post("/ai/automation/task/{task_id}/pause")
    async def pause_task(task_id: str):
        """暂停任务"""
        if await scheduler.pause_task(task_id):
            return {"success": True, "message": "任务已暂停"}
        raise HTTPException(status_code=400, detail="无法暂停任务")

    @app.post("/ai/automation/task/{task_id}/resume")
    async def resume_task(task_id: str):
        """恢复任务"""
        if await scheduler.resume_task(task_id):
            return {"success": True, "message": "任务已恢复"}
        raise HTTPException(status_code=400, detail="无法恢复任务")

    @app.post("/ai/automation/task/{task_id}/cancel")
    async def cancel_task(task_id: str):
        """取消任务"""
        if await scheduler.cancel_task(task_id):
            return {"success": True, "message": "任务已取消"}
        raise HTTPException(status_code=400, detail="无法取消任务")

    @app.get("/ai/automation/task/{task_id}/report")
    async def get_task_report(task_id: str):
        """获取任务报告"""
        task = scheduler.tasks.get(task_id)
        if not task:
            raise HTTPException(status_code=404, detail=f"任务 '{task_id}' 不存在")

        duration = 0
        if task.started_at and task.completed_at:
            duration = task.completed_at - task.started_at

        return {
            "success": True,
            "report": {
                "task_id": task.task_id,
                "instruction": task.instruction,
                "status": task.status.value,
                "total_steps": len(task.workflow),
                "completed_steps": task.current_step,
                "duration_seconds": duration,
                "retry_count": task.retry_count,
                "result_summary": task.result,
                "error_message": task.error_message
            }
        }
