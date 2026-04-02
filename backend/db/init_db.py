import asyncio
import uuid
import logging
import sys
import os

# Add parent dir to path to allow importing from other local modules
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from db.session import engine, AsyncSessionLocal
from db.models import Base, Tenant, ReportTemplate

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

async def init_db():
    logger.info("Drop/create all tables...")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    
    logger.info("Seeding DB with default tenant and templates...")
    async with AsyncSessionLocal() as session:
        # 1. Create a dummy tenant
        tenant = Tenant(
            id=uuid.uuid4(),
            name="VoxFlow Test Clinic"
        )
        session.add(tenant)
        
        # 2. Create basic templates for doctors
        anamnese_tpl = ReportTemplate(
            tenant_id=tenant.id,
            name="Anamnese e Exame Físico",
            description="Estrutura de anamnese padrão",
            target_roles=["doctor"],
            order_index=0,
            prompt_template='''Você é um médico especialista clínico. Com base na transcrição, gere uma anamnese no formato JSON:
{
    "queixa_principal": "...",
    "historia_doenca_atual": "...",
    "antecedentes": "...",
    "exame_fisico": "..."
}

TRANSCRIÇÃO:
{transcription}
'''
        )
        reasoning_tpl = ReportTemplate(
            tenant_id=tenant.id,
            name="Raciocínio Clínico",
            description="Discussão do caso e conduta",
            target_roles=["doctor"],
            order_index=1,
            prompt_template='''Você é um médico clínico experiente. 
Forneça um raciocínio clínico detalhado (Análise, Diagnóstico provável, Conduta).

DIRETRIZES:
{rag_context}

CONSULTA:
{transcription}
'''
        )
        orientations_tpl = ReportTemplate(
            tenant_id=tenant.id,
            name="Orientações ao Paciente",
            description="Carta linguagem leiga",
            target_roles=["doctor", "nurse"],
            order_index=2,
            prompt_template='''Você é um médico cuidadoso. Escreva uma orientação ao paciente leigo baseada nesta consulta:

CONSULTA:
{transcription}
'''
        )

        # 3. Create basic templates for nurses
        nurse_tpl = ReportTemplate(
            tenant_id=tenant.id,
            name="Evolução de Enfermagem",
            description="Registros da enfermagem",
            target_roles=["nurse"],
            order_index=0,
            prompt_template='''Você é um(a) enfermeiro(a). Relate detalhadamente a evolução baseada na transcrição.
            
CONSULTA:
{transcription}
'''
        )
        
        session.add_all([anamnese_tpl, reasoning_tpl, orientations_tpl, nurse_tpl])
        await session.commit()
    logger.info("Database initialized successfully!")

if __name__ == "__main__":
    asyncio.run(init_db())
