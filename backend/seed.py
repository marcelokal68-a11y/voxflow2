import asyncio
import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from db.session import engine, get_db
from db.models import Base, ReportTemplate

async def seed_templates():
    async with engine.begin() as conn:
        # Create tables just in case (if not alembic managed yet)
        await conn.run_sync(Base.metadata.create_all)
        
    default_tenant = uuid.UUID("00000000-0000-0000-0000-000000000000")
    
    templates = [
        ReportTemplate(
            tenant_id=default_tenant,
            name="resumo",
            description="Resumo Clínico e Queixa Principal",
            target_roles=["doctor"],
            prompt_template="""Você receberá uma transcrição clínica.
Extraia os seguintes pontos, formatando em markdown:
1. **Motivo da Consulta (Queixa Principal)**
2. **História da Moléstia Atual (HMA)**
3. **Sinais e Sintomas Relatados**

Resuma com clareza. Use termos médicos adequados.""",
            order_index=0,
            is_active=True
        ),
        ReportTemplate(
            tenant_id=default_tenant,
            name="conduta",
            description="Plano de Ação e Conduta",
            target_roles=["doctor"],
            prompt_template="""A partir da transcrição clínica fornecida, liste o Plano de Ação acordado.
Inclua, com marcadores claro:
- Exames solicitados
- Medicações prescritas
- Recomendações e orientações dadas ao paciente
- Prazo para retorno (se mencionado).

Se as informações não existirem na transcrição, indique: 'Nenhuma conduta específica foi capturada no áudio.'""",
            order_index=1,
            is_active=True
        )
    ]
    
    async for db in get_db():
        for tpl in templates:
            # Check if exists
            from sqlalchemy.future import select
            q = select(ReportTemplate).where(ReportTemplate.tenant_id == default_tenant, ReportTemplate.name == tpl.name)
            res = await db.execute(q)
            if not res.scalar_one_or_none():
                db.add(tpl)
                print(f"Adding template: {tpl.name}")
            else:
                print(f"Template {tpl.name} already exists.")
        await db.commit()
        print("Seed finalizado!")
        break

if __name__ == "__main__":
    asyncio.run(seed_templates())
