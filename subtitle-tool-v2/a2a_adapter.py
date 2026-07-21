"""
A2A (Agent-to-Agent) Protocol Adapter
提供符合 A2A 协议的端点，支持 Agent Card、任务发送、SSE 订阅和技能查询
"""

import json
import asyncio
import logging
from typing import Optional, Dict, List, Any, AsyncGenerator
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from ai_automation import TaskScheduler, InstructionParser, TaskStatus

logger = logging.getLogger(__name__)

# ==================== 数据模型 ====================

class A2AMessagePart(BaseModel):
    """A2A 消息片段"""
    text: Optional[str] = Field(None, description="文本内容")


class A2AMessage(BaseModel):
    """A2A 消息体"""
    role: str = Field(..., description="消息角色: user / agent")
    parts: List[A2AMessagePart] = Field(..., min_length=1, description="消息片段列表")


class A2ATaskSendRequest(BaseModel):
    """A2A 任务发送请求"""
    id: str = Field(..., description="任务ID")
    message: A2AMessage = Field(..., description="用户消息")


class A2AStatusUpdate(BaseModel):
    """A2A 任务状态更新"""
    state: str = Field(..., description="任务状态")
    message: Optional[str] = Field(None, description="状态描述")


class A2AArtifact(BaseModel):
    """A2A 任务产物"""
    name: str = Field(..., description="产物名称")
    parts: List[Dict[str, Any]] = Field(..., description="产物内容片段")


# ==================== Agent 元数据 ====================

AGENT_NAME = "SubtitleTool Agent"
AGENT_DESCRIPTION = "AI-powered video subtitle processing agent"
AGENT_URL = "http://localhost:19005"
AGENT_VERSION = "1.0.0"

AGENT_CAPABILITIES = {
    "streaming": True,
    "pushNotifications": False
}

AGENT_SKILLS = [
    {
        "id": "transcribe",
        "name": "Video Transcription",
        "description": "Extract audio and generate subtitles"
    },
    {
        "id": "translate",
        "name": "Subtitle Translation",
        "description": "Translate subtitles between languages"
    },
    {
        "id": "dub",
        "name": "Video Dubbing",
        "description": "Generate dubbed audio with TTS"
    },
    {
        "id": "compose",
        "name": "Video Composition",
        "description": "Burn subtitles and merge audio into video"
    }
]


# ==================== A2A Adapter ====================

class A2AAdapter:
    """
    A2A Protocol Adapter

    功能:
        - 封装 Agent 元数据
        - 提供任务提交与状态追踪接口
        - 支持 SSE 流式进度推送
    """

    def __init__(self, scheduler: TaskScheduler):
        """
        初始化 A2A Adapter

        参数:
            scheduler: TaskScheduler 实例
        """
        self.scheduler = scheduler

    def get_agent_card(self) -> Dict[str, Any]:
        """
        获取 Agent Card 元数据

        返回:
            Agent Card JSON 对象
        """
        return {
            "name": AGENT_NAME,
            "description": AGENT_DESCRIPTION,
            "url": AGENT_URL,
            "version": AGENT_VERSION,
            "capabilities": AGENT_CAPABILITIES,
            "skills": AGENT_SKILLS
        }

    def get_skills(self) -> List[Dict[str, Any]]:
        """
        获取可用技能列表

        返回:
            技能列表
        """
        return AGENT_SKILLS

    def _extract_instruction(self, message: A2AMessage) -> str:
        """
        从 A2A 消息中提取自然语言指令

        参数:
            message: A2A 消息体

        返回:
            拼接后的文本指令
        """
        texts: List[str] = []
        for part in message.parts:
            if part.text:
                texts.append(part.text)
        return " ".join(texts).strip()

    async def send_task(self, request: A2ATaskSendRequest) -> Dict[str, Any]:
        """
        同步发送任务并等待结果

        参数:
            request: A2A 任务发送请求

        返回:
            包含任务ID、状态和结果的字典
        """
        instruction = self._extract_instruction(request.message)
        if not instruction:
            raise HTTPException(status_code=400, detail="消息中未包含有效文本指令")

        # 解析指令以推断需要的视频路径（当前无路径时留空列表）
        parsed = InstructionParser.parse(instruction)

        # 提交任务（无视频路径时传空列表，由后续步骤处理）
        task_id = await self.scheduler.submit_task(instruction, [])

        # 等待任务完成（轮询）
        max_wait = 300  # 最大等待 300 秒
        interval = 0.5
        waited = 0.0
        while waited < max_wait:
            task = self.scheduler.tasks.get(task_id)
            if not task:
                break
            if task.status in (TaskStatus.COMPLETED, TaskStatus.FAILED):
                break
            await asyncio.sleep(interval)
            waited += interval

        task = self.scheduler.tasks.get(task_id)
        if not task:
            raise HTTPException(status_code=500, detail="任务创建后丢失")

        status = self.scheduler.get_task_status(task_id)
        response: Dict[str, Any] = {
            "id": request.id,
            "status": {
                "state": status.status if status else "unknown",
                "message": task.error_message if task.error_message else None
            },
            "artifacts": []
        }

        if task.status == TaskStatus.COMPLETED:
            response["artifacts"].append({
                "name": "task_result",
                "parts": [{"text": json.dumps(task.result, ensure_ascii=False)}]
            })
        elif task.status == TaskStatus.FAILED:
            response["status"]["message"] = task.error_message or "任务执行失败"

        return response

    async def send_task_subscribe(self, request: A2ATaskSendRequest) -> AsyncGenerator[str, None]:
        """
        发送任务并返回 SSE 流式进度

        参数:
            request: A2A 任务发送请求

        生成:
            SSE 格式的事件字符串
        """
        instruction = self._extract_instruction(request.message)
        if not instruction:
            yield self._sse_event("task_status", {
                "state": "failed",
                "message": "消息中未包含有效文本指令"
            })
            return

        task_id = await self.scheduler.submit_task(instruction, [])
        task = self.scheduler.tasks.get(task_id)
        if not task:
            yield self._sse_event("task_status", {
                "state": "failed",
                "message": "任务创建失败"
            })
            return

        # 发送任务已创建事件
        yield self._sse_event("task_status", {
            "state": "submitted",
            "task_id": task_id
        })

        # 轮询任务状态并推送 SSE
        max_wait = 300
        interval = 0.5
        waited = 0.0
        last_progress = -1.0
        while waited < max_wait:
            task = self.scheduler.tasks.get(task_id)
            if not task:
                yield self._sse_event("task_status", {"state": "failed", "message": "任务丢失"})
                return

            # 进度变化时推送
            if task.progress != last_progress:
                last_progress = task.progress
                yield self._sse_event("task_status", {
                    "state": task.status.value,
                    "progress": task.progress,
                    "current_step": task.current_step,
                    "total_steps": len(task.workflow)
                })

            if task.status == TaskStatus.COMPLETED:
                yield self._sse_event("task_artifact", {
                    "name": "task_result",
                    "parts": [{"text": json.dumps(task.result, ensure_ascii=False)}]
                })
                yield self._sse_event("task_status", {"state": "completed"})
                return

            if task.status == TaskStatus.FAILED:
                yield self._sse_event("task_status", {
                    "state": "failed",
                    "message": task.error_message or "任务执行失败"
                })
                return

            await asyncio.sleep(interval)
            waited += interval

        # 超时
        yield self._sse_event("task_status", {
            "state": "failed",
            "message": "任务执行超时"
        })

    @staticmethod
    def _sse_event(event_type: str, data: Dict[str, Any]) -> str:
        """
        构造 SSE 事件字符串

        参数:
            event_type: 事件类型
            data: 事件数据字典

        返回:
            SSE 格式字符串
        """
        return f"event: {event_type}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


# ==================== FastAPI 路由注册 ====================

def register_a2a_routes(app: FastAPI, scheduler: TaskScheduler) -> None:
    """
    注册 A2A 协议路由到 FastAPI 应用

    参数:
        app: FastAPI 应用实例
        scheduler: TaskScheduler 实例
    """
    adapter = A2AAdapter(scheduler)

    @app.get("/.well-known/agent.json")
    async def agent_card() -> JSONResponse:
        """Agent Card 端点"""
        return JSONResponse(content=adapter.get_agent_card())

    @app.post("/a2a/tasks/send")
    async def tasks_send(request: A2ATaskSendRequest) -> Dict[str, Any]:
        """同步发送任务端点"""
        return await adapter.send_task(request)

    @app.post("/a2a/tasks/sendSubscribe")
    async def tasks_send_subscribe(request: A2ATaskSendRequest) -> StreamingResponse:
        """订阅式任务发送端点（SSE）"""
        async def event_generator() -> AsyncGenerator[str, None]:
            async for event in adapter.send_task_subscribe(request):
                yield event

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
            }
        )

    @app.get("/a2a/skills")
    async def list_skills() -> Dict[str, Any]:
        """技能列表端点"""
        return {"skills": adapter.get_skills()}
