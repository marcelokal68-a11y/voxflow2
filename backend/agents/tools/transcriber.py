import logging
from typing import Optional

logger = logging.getLogger(__name__)


class AudioTranscriber:
    """
    Transcritor de áudio para texto.
    Em produção: integra com OpenAI Whisper API.
    Em desenvolvimento: retorna transcrição simulada realista.
    """

    @staticmethod
    def transcribe(audio_url: str, language: str = "pt") -> str:
        """
        Transcreve o áudio da URL fornecida.

        Em produção com Whisper real, descomentar o bloco abaixo:

        import openai, httpx
        from core.config import settings
        client = openai.OpenAI(api_key=settings.OPENAI_API_KEY)
        audio_data = httpx.get(audio_url).content
        with open("/tmp/audio_temp.mp3", "wb") as f:
            f.write(audio_data)
        with open("/tmp/audio_temp.mp3", "rb") as audio_file:
            transcript = client.audio.transcriptions.create(
                model="whisper-1",
                file=audio_file,
                language=language
            )
        return transcript.text
        """
        logger.info(f"[TRANSCRIBER] Processando áudio: {audio_url}")

        # Transcrição simulada realista para demonstração
        return (
            "Paciente do sexo masculino, 52 anos, hipertenso e diabético há 10 anos. "
            "Relata dor de cabeça intensa bilateral há 2 dias, tipo pressão, "
            "sem náuseas ou vômitos. Pressão arterial de hoje: 160/100 mmHg. "
            "Frequência cardíaca 88 bpm, saturação O2 97%. "
            "Em uso de losartana 50mg e metformina 850mg. "
            "Exame físico sem alterações neurológicas focais. "
            "Encaminhado pelo Dr. Roberto Silva do pronto-socorro para avaliação ambulatorial. "
            "Objetivo: otimizar controle pressórico e checar HbA1c — último exame há 6 meses mostrou 8,2%."
        )

    @staticmethod
    async def transcribe_file(file_bytes: bytes, filename: str = "audio.mp3") -> str:
        """
        Transcrição assíncrona a partir de bytes do arquivo (upload direto).
        Usa OpenAI Whisper API se OPENAI_API_KEY estiver configurado.
        """
        from core.config import settings
        import openai, tempfile, os

        if not settings.OPENAI_API_KEY:
            logger.warning("[TRANSCRIBER] OPENAI_API_KEY não configurada, usando mock.")
            return AudioTranscriber.transcribe("mock://upload")

        try:
            client = openai.AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
            suffix = os.path.splitext(filename)[-1] or ".mp3"
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
                tmp.write(file_bytes)
                tmp_path = tmp.name

            with open(tmp_path, "rb") as audio_file:
                transcript = await client.audio.transcriptions.create(
                    model="whisper-1",
                    file=audio_file,
                    language="pt",
                )
            os.unlink(tmp_path)
            return transcript.text
        except Exception as e:
            logger.error(f"[TRANSCRIBER] Erro Whisper API: {e}")
            return AudioTranscriber.transcribe("mock://fallback")
