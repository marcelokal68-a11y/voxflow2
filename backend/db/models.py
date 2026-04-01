import uuid
from sqlalchemy import Column, String, ForeignKey, DateTime, JSON, Text
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import declarative_base, relationship
from datetime import datetime, timezone

Base = declarative_base()

def generate_uuid():
    return uuid.uuid4()

class Holding(Base):
    __tablename__ = "holdings"

    id = Column(UUID(as_uuid=True), primary_key=True, default=generate_uuid)
    name = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    tenants = relationship("Tenant", back_populates="holding")

class Tenant(Base):
    __tablename__ = "tenants"

    id = Column(UUID(as_uuid=True), primary_key=True, default=generate_uuid)
    holding_id = Column(UUID(as_uuid=True), ForeignKey("holdings.id"), nullable=True)
    name = Column(String(255), nullable=False)
    config_jsonb = Column(JSONB, nullable=True)
    
    holding = relationship("Holding", back_populates="tenants")
    users = relationship("User", back_populates="tenant")
    patients = relationship("Patient", back_populates="tenant")

class User(Base):
    """ Profissionais e Médicos """
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=generate_uuid)
    tenant_id = Column(UUID(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    name = Column(String(255), nullable=False)
    crm = Column(String(50), nullable=True)
    specialty = Column(String(100), nullable=True)
    role = Column(String(50), default="doctor") # Admin, Staff, Doctor

    tenant = relationship("Tenant", back_populates="users")
    encounters = relationship("MedicalEncounter", back_populates="user")

class Patient(Base):
    """ Tabela de Pacientes Isolada por Tenant """
    __tablename__ = "patients"

    id = Column(UUID(as_uuid=True), primary_key=True, default=generate_uuid)
    tenant_id = Column(UUID(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    name_encrypted = Column(Text, nullable=False) # Para anonimização em repouso
    document_hash = Column(String(255), nullable=True, unique=True) # CPF indexável e cego
    medical_record_number = Column(String(100), nullable=True)

    tenant = relationship("Tenant", back_populates="patients")
    encounters = relationship("MedicalEncounter", back_populates="patient")

class MedicalEncounter(Base):
    """ Evento Clínico - O resultado da IA (Transcrição > RAG > Estrutura) """
    __tablename__ = "medical_encounters"

    id = Column(UUID(as_uuid=True), primary_key=True, default=generate_uuid)
    patient_id = Column(UUID(as_uuid=True), ForeignKey("patients.id"), nullable=False)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    
    audio_s3_url = Column(String(255), nullable=True)
    transcription = Column(Text, nullable=True)
    
    structured_anamnesis = Column(JSONB, nullable=True)
    clinical_reasoning = Column(Text, nullable=True)
    suggested_conducts = Column(JSONB, nullable=True)
    
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    patient = relationship("Patient", back_populates="encounters")
    user = relationship("User", back_populates="encounters")
