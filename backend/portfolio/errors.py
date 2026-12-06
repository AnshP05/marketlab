class InvalidQuantityError(ValueError):
    pass

class InvalidAccountNameError(ValueError):
    pass

class FinnHubAPIError(ValueError):
    pass

class FinnHubRateLimitError(FinnHubAPIError):
    pass

class InvalidPositionIdError(ValueError):
    pass
