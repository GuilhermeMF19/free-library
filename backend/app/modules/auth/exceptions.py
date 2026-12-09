from fastapi import HTTPException, status


class EmailAlreadyRegisteredError(HTTPException):
    """Raised when attempting to register with an email already in use."""

    def __init__(self) -> None:
        super().__init__(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )


class InvalidCredentialsError(HTTPException):
    """Raised when login credentials do not match any active account."""

    def __init__(self) -> None:
        super().__init__(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )


class DemoPlanSwitchDisabledError(HTTPException):
    """Raised when runtime demo plan switching is disabled by configuration."""

    def __init__(self) -> None:
        super().__init__(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo plan switching is disabled",
        )
