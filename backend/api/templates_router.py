from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from typing import List, Optional
from pydantic import BaseModel
import uuid

from db.session import get_db
from db.models import ReportTemplate

router = APIRouter(prefix="/api/v1/admin/templates", tags=["templates"])

class TemplateCreate(BaseModel):
    name: str
    target_roles: List[str]
    prompt_template: str
    description: Optional[str] = None
    is_active: bool = True
    order_index: int = 0
    tenant_id: str

class TemplateUpdate(BaseModel):
    name: Optional[str] = None
    target_roles: Optional[List[str]] = None
    prompt_template: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None
    order_index: Optional[int] = None

class TemplateResponse(BaseModel):
    id: str
    tenant_id: str
    name: str
    description: Optional[str]
    target_roles: List[str]
    prompt_template: str
    order_index: int
    is_active: bool

    class Config:
        orm_mode = True

@router.get("", response_model=List[TemplateResponse])
async def list_templates(role: Optional[str] = None, tenant_id: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    query = select(ReportTemplate)
    if tenant_id:
        query = query.where(ReportTemplate.tenant_id == tenant_id)
        
    result = await db.execute(query)
    templates = result.scalars().all()
    
    # Filter by role using python (since JSON array contains checks vary by DB)
    if role:
        templates = [t for t in templates if role in t.target_roles]
        
    # Sort by order_index
    templates = sorted(templates, key=lambda x: x.order_index)
        
    # Convert uuids to strings
    res = []
    for t in templates:
        t_dict = {
            "id": str(t.id),
            "tenant_id": str(t.tenant_id),
            "name": t.name,
            "description": t.description,
            "target_roles": t.target_roles,
            "prompt_template": t.prompt_template,
            "order_index": t.order_index,
            "is_active": t.is_active
        }
        res.append(t_dict)
    return res

@router.post("", response_model=TemplateResponse)
async def create_template(template: TemplateCreate, db: AsyncSession = Depends(get_db)):
    # Convert tenant ID string to UUID if needed, here models handles it if we pass UUID string, but sqlalchemy generic Uuid accepts python uuid
    tenant_uuid = uuid.UUID(template.tenant_id)
    
    db_template = ReportTemplate(
        tenant_id=tenant_uuid,
        name=template.name,
        target_roles=template.target_roles,
        prompt_template=template.prompt_template,
        description=template.description,
        is_active=template.is_active,
        order_index=template.order_index
    )
    db.add(db_template)
    await db.commit()
    await db.refresh(db_template)
    
    return {
        "id": str(db_template.id),
        "tenant_id": str(db_template.tenant_id),
        "name": db_template.name,
        "description": db_template.description,
        "target_roles": db_template.target_roles,
        "prompt_template": db_template.prompt_template,
        "order_index": db_template.order_index,
        "is_active": db_template.is_active
    }

@router.put("/{template_id}", response_model=TemplateResponse)
async def update_template(template_id: str, template: TemplateUpdate, db: AsyncSession = Depends(get_db)):
    query = select(ReportTemplate).where(ReportTemplate.id == uuid.UUID(template_id))
    result = await db.execute(query)
    db_template = result.scalar_one_or_none()
    
    if not db_template:
        raise HTTPException(status_code=404, detail="Template not found")
        
    update_data = template.dict(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_template, key, value)
        
    await db.commit()
    await db.refresh(db_template)
    
    return {
        "id": str(db_template.id),
        "tenant_id": str(db_template.tenant_id),
        "name": db_template.name,
        "description": db_template.description,
        "target_roles": db_template.target_roles,
        "prompt_template": db_template.prompt_template,
        "order_index": db_template.order_index,
        "is_active": db_template.is_active
    }

@router.delete("/{template_id}")
async def delete_template(template_id: str, db: AsyncSession = Depends(get_db)):
    query = select(ReportTemplate).where(ReportTemplate.id == uuid.UUID(template_id))
    result = await db.execute(query)
    template = result.scalar_one_or_none()
    
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
        
    await db.delete(template)
    await db.commit()
    return {"status": "success"}
