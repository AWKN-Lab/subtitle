"""
用户认证服务
"""
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import Optional
from datetime import datetime, timedelta
from app.models.models import User, VerificationCode
from app.core.security import get_password_hash, verify_password, generate_verification_code
from app.core.config import settings
import aiosmtplib
from email.message import EmailMessage


class UserService:
    """用户服务"""
    
    @staticmethod
    async def get_by_email(db: AsyncSession, email: str) -> Optional[User]:
        """根据邮箱获取用户"""
        result = await db.execute(select(User).where(User.email == email))
        return result.scalar_one_or_none()
    
    @staticmethod
    async def get_by_id(db: AsyncSession, user_id: str) -> Optional[User]:
        """根据ID获取用户"""
        result = await db.execute(select(User).where(User.id == user_id))
        return result.scalar_one_or_none()
    
    @staticmethod
    async def create(db: AsyncSession, email: str, password: str, nickname: Optional[str] = None) -> User:
        """创建用户"""
        user = User(
            email=email,
            password_hash=get_password_hash(password),
            nickname=nickname or email.split("@")[0]
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user
    
    @staticmethod
    async def authenticate(db: AsyncSession, email: str, password: str) -> Optional[User]:
        """验证用户"""
        user = await UserService.get_by_email(db, email)
        if not user:
            return None
        if not verify_password(password, user.password_hash):
            return None
        return user
    
    @staticmethod
    async def verify_email(db: AsyncSession, user_id: str) -> bool:
        """验证邮箱"""
        user = await UserService.get_by_id(db, user_id)
        if user:
            user.is_verified = True
            await db.commit()
            return True
        return False


class EmailService:
    """邮件服务"""
    
    @staticmethod
    async def send_verification_code(db: AsyncSession, email: str, purpose: str = "register") -> bool:
        """发送验证码"""
        # 生成验证码
        code = generate_verification_code()
        
        # 保存验证码到数据库
        verification = VerificationCode(
            email=email,
            code=code,
            purpose=purpose,
            expires_at=datetime.utcnow() + timedelta(minutes=10)
        )
        db.add(verification)
        await db.commit()
        
        # 发送邮件
        try:
            message = EmailMessage()
            message["From"] = settings.EMAIL_FROM
            message["To"] = email
            message["Subject"] = f"智影字幕通 - 验证码"
            message.set_content(f"您的验证码是: {code}\n\n验证码10分钟内有效，请勿泄露给他人。")
            
            await aiosmtplib.send(
                message,
                hostname=settings.SMTP_HOST,
                port=settings.SMTP_PORT,
                username=settings.SMTP_USER,
                password=settings.SMTP_PASSWORD,
                start_tls=True
            )
            return True
        except Exception as e:
            print(f"发送邮件失败: {e}")
            return False
    
    @staticmethod
    async def verify_code(db: AsyncSession, email: str, code: str, purpose: str = "register") -> bool:
        """验证验证码"""
        result = await db.execute(
            select(VerificationCode)
            .where(VerificationCode.email == email)
            .where(VerificationCode.code == code)
            .where(VerificationCode.purpose == purpose)
            .where(VerificationCode.is_used == False)
            .where(VerificationCode.expires_at > datetime.utcnow())
        )
        verification = result.scalar_one_or_none()
        
        if verification:
            verification.is_used = True
            await db.commit()
            return True
        return False
