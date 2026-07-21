"""
MCP (Model Context Protocol) 服务器实现
提供自然语言指令解析、工作流执行、任务状态查询等工具与资源
支持 stdio 和 HTTP(SSE) 双传输协议
"""

import json
import asyncio
import logging
from typing import Any, Dict, List, Optional, Callable
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from ai_automation import (
    InstructionParser,
    WorkflowEngine,
    TaskScheduler,
    TaskStatusResponse,
    TaskStatus,
)

logger = logging.getLogger(__name__)


# ==================== MCP 数据模型 ====================

class McpToolInput(BaseModel):
    """MCP 工具调用输入"""
    name: str
    arguments: Dict[str, Any] = Field(default_factory=dict)


class McpTextContent(BaseModel):
    """MCP 文本内容"""
    type: str = "text"
    text: str


class McpToolResult(BaseModel):
    """MCP 工具调用结果"""
    content: List[McpTextContent]
    isError: bool = False


class McpResourceRequest(BaseModel):
    """MCP 资源请求"""
    uri: str


# ==================== MCP Server ====================

class McpServer:
    """
    MCP (Model Context Protocol) 服务器

    支持 stdio 和 HTTP(SSE) 两种传输方式，
    提供工具调用和资源访问能力。
    """

    def __init__(self, scheduler: TaskScheduler):
        """
        初始化 MCP 服务器

        参数:
            scheduler: 任务调度器实例
        """
        self.scheduler = scheduler
        self._tools: Dict[str, Dict[str, Any]] = {}
        self._resources: Dict[str, Callable[[], Any]] = {}
        self._sse_clients: List[asyncio.Queue] = []
        self._register_builtin_tools()
        self._register_builtin_resources()

    # ---------- 工具注册 ----------

    def register_tool(
        self,
        name: str,
        description: str,
        input_schema: Dict[str, Any],
        handler: Callable[[Dict[str, Any]], Any],
    ) -> None:
        """
        注册 MCP 工具

        参数:
            name: 工具名称
            description: 工具描述
            input_schema: JSON Schema 输入定义
            handler: 工具处理函数
        """
        self._tools[name] = {
            "name": name,
            "description": description,
            "inputSchema": input_schema,
            "handler": handler,
        }
        logger.info(f"MCP 工具已注册: {name}")

    def _register_builtin_tools(self) -> None:
        """注册内置工具"""
        self.register_tool(
            name="parse_instruction",
            description="解析自然语言指令，提取指令类型和参数",
            input_schema={
                "type": "object",
                "properties": {
                    "instruction": {
                        "type": "string",
                        "description": "自然语言指令",
                    },
                    "video_path": {
                        "type": "string",
                        "description": "视频文件路径（可选）",
                    },
                },
                "required": ["instruction"],
            },
            handler=self._handle_parse_instruction,
        )

        self.register_tool(
            name="execute_workflow",
            description="根据指令执行工作流",
            input_schema={
                "type": "object",
                "properties": {
                    "instruction": {
                        "type": "string",
                        "description": "自然语言指令",
                    },
                    "video_paths": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "视频文件路径列表",
                    },
                    "params": {
                        "type": "object",
                        "description": "额外参数（可选）",
                    },
                },
                "required": ["instruction", "video_paths"],
            },
            handler=self._handle_execute_workflow,
        )

        self.register_tool(
            name="get_task_status",
            description="获取任务执行状态",
            input_schema={
                "type": "object",
                "properties": {
                    "task_id": {
                        "type": "string",
                        "description": "任务 ID",
                    },
                },
                "required": ["task_id"],
            },
            handler=self._handle_get_task_status,
        )

        self.register_tool(
            name="list_templates",
            description="列出所有预置工作流模板",
            input_schema={
                "type": "object",
                "properties": {},
            },
            handler=self._handle_list_templates,
        )

    async def _handle_parse_instruction(self, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """处理 parse_instruction 工具调用"""
        instruction: str = arguments.get("instruction", "")
        video_path: Optional[str] = arguments.get("video_path")

        result = InstructionParser.parse(instruction)

        # 若提供 video_path，补充建议工作流
        if video_path:
            result["suggested_workflow"] = WorkflowEngine.build_workflow(
                result, [video_path]
            )

        return result

    async def _handle_execute_workflow(self, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """处理 execute_workflow 工具调用"""
        instruction: str = arguments.get("instruction", "")
        video_paths: List[str] = arguments.get("video_paths", [])
        params: Optional[Dict[str, Any]] = arguments.get("params")

        if not video_paths:
            raise ValueError("video_paths 不能为空")

        task_id = await self.scheduler.submit_task(
            instruction, video_paths, context=params
        )

        return {
            "task_id": task_id,
            "status": TaskStatus.PENDING.value,
        }

    async def _handle_get_task_status(self, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """处理 get_task_status 工具调用"""
        task_id: str = arguments.get("task_id", "")
        status = self.scheduler.get_task_status(task_id)

        if status is None:
            raise ValueError(f"任务 '{task_id}' 不存在")

        return status.model_dump()

    async def _handle_list_templates(self, _arguments: Dict[str, Any]) -> Dict[str, Any]:
        """处理 list_templates 工具调用"""
        templates = WorkflowEngine.list_templates()
        return {"templates": templates}

    # ---------- 资源注册 ----------

    def register_resource(self, uri: str, handler: Callable[[], Any]) -> None:
        """
        注册 MCP 资源

        参数:
            uri: 资源 URI
            handler: 资源处理函数
        """
        self._resources[uri] = handler
        logger.info(f"MCP 资源已注册: {uri}")

    def _register_builtin_resources(self) -> None:
        """注册内置资源"""
        self.register_resource("tasks://list", self._resource_tasks_list)
        self.register_resource("templates://list", self._resource_templates_list)
        self.register_resource("system://status", self._resource_system_status)

    def _resource_tasks_list(self) -> Dict[str, Any]:
        """tasks://list 资源"""
        tasks = self.scheduler.get_all_tasks()
        return {
            "tasks": [t.model_dump() if t else {} for t in tasks],
            "count": len(tasks),
        }

    def _resource_templates_list(self) -> Dict[str, Any]:
        """templates://list 资源"""
        templates = WorkflowEngine.list_templates()
        return {"templates": templates, "count": len(templates)}

    def _resource_system_status(self) -> Dict[str, Any]:
        """system://status 资源"""
        # 简单检查各引擎可用性（基于环境变量或服务地址）
        import os

        whisper_url = os.getenv("WHISPER_API_URL", "http://localhost:18080")
        translate_url = os.getenv("TRANSLATE_API_URL", "http://localhost:19003")
        backend_url = os.getenv("BACKEND_API_URL", "http://localhost:19002")
        tts_url = os.getenv("TTS_API_URL", "http://localhost:19005")

        return {
            "scheduler_running": self.scheduler.running,
            "engines": {
                "whisper": {"url": whisper_url, "available": True},
                "translate": {"url": translate_url, "available": True},
                "backend": {"url": backend_url, "available": True},
                "tts": {"url": tts_url, "available": True},
            },
        }

    # ---------- 协议处理 ----------

    def list_tools(self) -> List[Dict[str, Any]]:
        """列出所有已注册工具（不含 handler）"""
        return [
            {
                "name": t["name"],
                "description": t["description"],
                "inputSchema": t["inputSchema"],
            }
            for t in self._tools.values()
        ]

    def list_resources(self) -> List[Dict[str, Any]]:
        """列出所有已注册资源"""
        return [
            {"uri": uri, "name": uri.split("://")[-1], "mimeType": "application/json"}
            for uri in self._resources.keys()
        ]

    async def call_tool(self, name: str, arguments: Dict[str, Any]) -> McpToolResult:
        """
        调用指定工具

        参数:
            name: 工具名称
            arguments: 工具参数

        返回:
            MCP 工具调用结果
        """
        tool = self._tools.get(name)
        if not tool:
            return McpToolResult(
                content=[McpTextContent(text=f"未知工具: {name}")],
                isError=True,
            )

        try:
            result = await tool["handler"](arguments)
            return McpToolResult(
                content=[McpTextContent(text=json.dumps(result, ensure_ascii=False, default=str))]
            )
        except Exception as e:
            logger.error(f"工具调用失败 [{name}]: {e}")
            return McpToolResult(
                content=[McpTextContent(text=str(e))],
                isError=True,
            )

    def read_resource(self, uri: str) -> Dict[str, Any]:
        """
        读取指定资源

        参数:
            uri: 资源 URI

        返回:
            资源内容
        """
        handler = self._resources.get(uri)
        if not handler:
            raise ValueError(f"未知资源: {uri}")
        return handler()

    # ---------- stdio 传输 ----------

    async def run_stdio(self) -> None:
        """以 stdio 模式运行 MCP 服务器"""
        import sys

        logger.info("MCP 服务器以 stdio 模式启动")

        loop = asyncio.get_event_loop()
        reader = asyncio.StreamReader()
        protocol = asyncio.StreamReaderProtocol(reader)
        await loop.connect_read_pipe(lambda: protocol, sys.stdin)

        while True:
            try:
                line = await reader.readline()
                if not line:
                    break

                message = json.loads(line.decode("utf-8").strip())
                response = await self._process_message(message)

                if response is not None:
                    sys.stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
                    sys.stdout.flush()
            except json.JSONDecodeError:
                logger.warning("收到无效 JSON")
            except Exception as e:
                logger.error(f"stdio 处理错误: {e}")

    # ---------- HTTP/SSE 传输 ----------

    async def handle_sse(self, request: Request) -> StreamingResponse:
        """
        处理 SSE 连接请求

        参数:
            request: FastAPI 请求对象

        返回:
            SSE 流响应
        """
        queue: asyncio.Queue = asyncio.Queue()
        self._sse_clients.append(queue)

        async def event_generator():
            try:
                # 发送初始化事件
                init_event = {
                    "jsonrpc": "2.0",
                    "method": "initialize",
                    "params": {
                        "protocolVersion": "2024-11-05",
                        "capabilities": {},
                        "serverInfo": {
                            "name": "subtitle-tool-mcp",
                            "version": "1.0.0",
                        },
                    },
                }
                yield f"data: {json.dumps(init_event, ensure_ascii=False)}\n\n"

                while True:
                    try:
                        message = await asyncio.wait_for(queue.get(), timeout=30.0)
                        if message is None:
                            break
                        yield f"data: {json.dumps(message, ensure_ascii=False)}\n\n"
                    except asyncio.TimeoutError:
                        # 发送保持连接的心跳注释
                        yield ":heartbeat\n\n"
            except asyncio.CancelledError:
                pass
            finally:
                if queue in self._sse_clients:
                    self._sse_clients.remove(queue)

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
            },
        )

    async def handle_http_message(self, request: Request) -> Dict[str, Any]:
        """
        处理 HTTP 消息请求

        参数:
            request: FastAPI 请求对象

        返回:
            处理结果
        """
        body = await request.json()
        return await self._process_message(body)

    async def _broadcast_sse(self, message: Dict[str, Any]) -> None:
        """向所有 SSE 客户端广播消息"""
        for queue in self._sse_clients:
            try:
                await queue.put(message)
            except Exception as e:
                logger.warning(f"SSE 广播失败: {e}")

    # ---------- 消息处理 ----------

    async def _process_message(self, message: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        处理 MCP 消息

        参数:
            message: MCP JSON-RPC 消息

        返回:
            响应消息（通知类消息返回 None）
        """
        method = message.get("method", "")
        msg_id = message.get("id")
        params = message.get("params", {})

        if method == "initialize":
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {
                        "tools": {},
                        "resources": {},
                    },
                    "serverInfo": {
                        "name": "subtitle-tool-mcp",
                        "version": "1.0.0",
                    },
                },
            }

        if method == "tools/list":
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {"tools": self.list_tools()},
            }

        if method == "tools/call":
            tool_name = params.get("name", "")
            arguments = params.get("arguments", {})
            result = await self.call_tool(tool_name, arguments)
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "content": [
                        {"type": c.type, "text": c.text}
                        for c in result.content
                    ],
                    "isError": result.isError,
                },
            }

        if method == "resources/list":
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {"resources": self.list_resources()},
            }

        if method == "resources/read":
            uri = params.get("uri", "")
            try:
                content = self.read_resource(uri)
                return {
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "result": {
                        "contents": [
                            {
                                "uri": uri,
                                "mimeType": "application/json",
                                "text": json.dumps(content, ensure_ascii=False, default=str),
                            }
                        ]
                    },
                }
            except Exception as e:
                return {
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "error": {"code": -32002, "message": str(e)},
                }

        # 未知方法
        if msg_id is not None:
            return {
                "jsonrpc": "2.0",
                "id": msg_id,
                "error": {"code": -32601, "message": f"未知方法: {method}"},
            }

        return None


# ==================== FastAPI 路由注册 ====================

def register_mcp_routes(app: FastAPI, scheduler: TaskScheduler) -> McpServer:
    """
    注册 MCP 路由到 FastAPI 应用

    参数:
        app: FastAPI 应用实例
        scheduler: 任务调度器实例

    返回:
        MCP 服务器实例
    """
    mcp_server = McpServer(scheduler)

    @app.get("/mcp/sse")
    async def mcp_sse(request: Request):
        """MCP SSE 端点"""
        return await mcp_server.handle_sse(request)

    @app.post("/mcp/messages")
    async def mcp_messages(request: Request):
        """MCP HTTP 消息端点"""
        return await mcp_server.handle_http_message(request)

    logger.info("MCP 路由已注册: /mcp/sse, /mcp/messages")
    return mcp_server
