import uuid
from sqlalchemy import Column, String, ForeignKey, DateTime, JSON, Text, Boolean, Integer, Uuid
from sqlalchemy.orm import declarative_base, relationship
from datetime import datetime, timezone

Base = declarative_base()

def generate_uuid():
    return uuid.uuid4()

class Holding(Base):
    __tablename__ = "holdings"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=generate_uuid)
    name = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    tenants = relationship("Tenant", back_populates="holding")

class Tenant(Base):
    __tablename__ = "tenants"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=generate_uuid)
    holding_id = Column(Uuid(as_uuid=True), ForeignKey("holdings.id"), nullable=True)
    name = Column(String(255), nullable=False)
    config_jsonb = Column(JSON, nullable=True)
    
    holding = relationship("Holding", back_populates="tenants")
    users = relationship("User", back_populates="tenant")
    patients = relationship("Patient", back_populates="tenant")
    report_templates = relationship("ReportTemplate", back_populates="tenant")

class User(Base):
    """ Profissionais e Médicos """
    __tablename__ = "users"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=generate_uuid)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    name = Column(String(255), nullable=False)
    crm = Column(String(50), nullable=True)
    specialty = Column(String(100), nullable=True)
    role = Column(String(50), default="doctor") # Admin, Staff, Doctor, Fisio, etc.

    tenant = relationship("Tenant", back_populates="users")
    encounters = relationship("MedicalEncounter", back_populates="user")

class Patient(Base):
    """ Tabela de Pacientes Isolada por Tenant """
    __tablename__ = "patients"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=generate_uuid)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    name_encrypted = Column(Text, nullable=False) # Para anonimização em repouso
    document_hash = Column(String(255), nullable=True, unique=True) # CPF indexável e cego
    medical_record_number = Column(String(100), nullable=True)

    tenant = relationship("Tenant", back_populates="patients")
    encounters = relationship("MedicalEncounter", back_populates="patient")

class MedicalEncounter(Base):
    """ Evento Clínico - O resultado da IA """
    __tablename__ = "medical_encounters"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=generate_uuid)
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("patients.id"), nullable=False)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False)
    
    audio_s3_url = Column(String(255), nullable=True)
    transcription = Column(Text, nullable=True)
    
    # Ao invés de colunas engessadas, podemos armazenar os relatórios dinâmicos aqui
    generated_reports = Column(JSON, nullable=True)
    
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    patient = relationship("Patient", back_populates="encounters")
    user = relationship("User", back_populates="encounters")

class ReportTemplate(Base):
    """ Fábrica de Prompts: Define quais relatórios são gerados e como """
    __tablename__ = "report_templates"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=generate_uuid)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    
    name = Column(String(255), nullable=False) # Ex: Anamnese
    description = Column(String(255), nullable=True)
    
    # Array de roles que recebem este relatorio. Ex: ["doctor", "nurse"]
    target_roles = Column(JSON, nullable=False, default=list)
    
    # O prompt do sistema real que sera injetado com {transcription} e {rag_context}
    prompt_template = Column(Text, nullable=False)
    
    # Para ordenar nas tabs do frontend
    order_index = Column(Integer, default=0)
    
    is_active = Column(Boolean, default=True)
    
    tenant = relationship("Tenant", back_populates="report_templates")
