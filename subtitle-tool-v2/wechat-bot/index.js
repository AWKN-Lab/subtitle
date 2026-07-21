const express = require('express');
const axios = require('axios');
const bodyParser = require('body-parser');
const crypto = require('crypto');

const app = express();
const PORT = 9005;

// 配置
const config = {
  wechat: {
    appId: 'YOUR_WECHAT_APPID',
    appSecret: 'YOUR_WECHAT_APPSECRET',
    token: 'wechat_clawbot_token_2026'
  }
};

// 中间件
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// 健康检查
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'wechat-clawbot-mcp',
    version: '1.0.0'
  });
});

// 微信验证接口
app.get('/webhook', (req, res) => {
  const { signature, timestamp, nonce, echostr } = req.query;
  
  // 验证签名
  const token = config.wechat.token;
  const str = [token, timestamp, nonce].sort().join('');
  const sha1 = crypto.createHash('sha1').update(str).digest('hex');
  
  if (sha1 === signature) {
    console.log('微信验证成功');
    res.send(echostr);
  } else {
    console.log('微信验证失败');
    res.status(401).send('验证失败');
  }
});

// 微信消息接收接口
app.post('/webhook', (req, res) => {
  console.log('收到微信消息:', req.body);
  
  // 简单的文本消息回复
  if (req.body.xml && req.body.xml.MsgType[0] === 'text') {
    const content = req.body.xml.Content[0];
    const fromUser = req.body.xml.FromUserName[0];
    const toUser = req.body.xml.ToUserName[0];
    
    const reply = {
      xml: {
        ToUserName: fromUser,
        FromUserName: toUser,
        CreateTime: Date.now(),
        MsgType: 'text',
        Content: `你好！你发送了: ${content}`
      }
    };
    
    console.log('回复消息:', reply);
    res.send(xml2js(reply));
  } else {
    res.send('success');
  }
});

// MCP接口 - 发送消息
app.post('/api/send-message', async (req, res) => {
  try {
    const { toUser, content } = req.body;
    console.log('发送消息请求:', { toUser, content });
    
    // 这里需要实现微信消息发送逻辑
    // 实际项目中需要调用微信API
    
    res.json({
      success: true,
      message: '消息发送成功',
      data: {
        toUser,
        content,
        timestamp: Date.now()
      }
    });
  } catch (error) {
    console.error('发送消息失败:', error);
    res.status(500).json({
      success: false,
      message: '发送消息失败'
    });
  }
});

// MCP接口 - 获取消息
app.get('/api/messages', (req, res) => {
  res.json({
    success: true,
    data: [
      {
        id: '1',
        fromUser: 'user1',
        content: '你好',
        timestamp: Date.now() - 3600000
      }
    ]
  });
});

// XML转换工具
function xml2js(obj) {
  let xml = '<xml>';
  for (const [key, value] of Object.entries(obj.xml)) {
    xml += `<${key}>${value}</${key}>`;
  }
  xml += '</xml>';
  return xml;
}

// 启动服务
app.listen(PORT, () => {
  console.log(`微信ClawBot MCP服务启动成功`);
  console.log(`服务地址: http://localhost:${PORT}`);
  console.log(`健康检查: http://localhost:${PORT}/health`);
  console.log(`微信验证: http://localhost:${PORT}/webhook`);
  console.log(`MCP接口: http://localhost:${PORT}/api`);
  console.log('\n请在微信开放平台配置:');
  console.log(`- URL: http://你的公网IP:${PORT}/webhook`);
  console.log(`- Token: ${config.wechat.token}`);
  console.log('\n注意: 你需要将AppID和AppSecret填入config对象中');
});
