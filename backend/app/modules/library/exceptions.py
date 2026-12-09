from fastapi import HTTPException, status


class ShelfNotEmptyError(Exception):
    """Raised when attempting to remove or replace a bookcase slot that contains books."""

    def __init__(self, slot_key: str, book_count: int) -> None:
        self.slot_key = slot_key
        self.book_count = book_count
        super().__init__(
            f"Bookcase slot '{slot_key}' still contains {book_count} book(s)"
        )


class LibraryNotFoundError(HTTPException):
    """Raised when the user's library cannot be found."""

    def __init__(self, detail: str = "Library not found") -> None:
        super().__init__(status_code=status.HTTP_404_NOT_FOUND, detail=detail)


class ShelfNotFoundError(HTTPException):
    """Raised when a requested shelf or target bookcase cannot be found."""

    def __init__(self, detail: str = "Shelf not found") -> None:
        super().__init__(status_code=status.HTTP_404_NOT_FOUND, detail=detail)


class SlugAlreadyTakenError(Exception):
    """Raised when a requested public_slug is already claimed by another library."""

    def __init__(self, slug: str) -> None:
        self.slug = slug
        super().__init__(f"Public slug '{slug}' is already in use")
