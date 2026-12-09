from fastapi import HTTPException, status


class BookNotFoundError(HTTPException):
    """Raised when a requested book does not exist or is not owned by the user."""

    def __init__(self, detail: str = "Book not found") -> None:
        super().__init__(status_code=status.HTTP_404_NOT_FOUND, detail=detail)


class BookValidationError(HTTPException):
    """Raised when book metadata or import payload fails domain validation."""

    def __init__(self, detail: str, status_code: int = status.HTTP_422_UNPROCESSABLE_CONTENT) -> None:
        super().__init__(status_code=status_code, detail=detail)


class ImportValidationError(Exception):
    """Raised when an imported document fails size, format, or extraction checks."""

    def __init__(self, status_code: int, detail: str) -> None:
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)
