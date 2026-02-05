from typing import Any, Dict, List

from pydantic import BaseModel


class UserProfile(BaseModel):
  profile_id: str
  impairment_type: str  # "visual", "cognitive", "motor", "none"
  preferences: Dict[str, Any] = {}
  history: List[Dict[str, Any]] = []

