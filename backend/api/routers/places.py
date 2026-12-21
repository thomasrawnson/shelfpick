from fastapi import APIRouter, Depends, HTTPException, Response

from api.dependencies import get_place_service
from api.schemas.place import PlaceCreate, PlaceUpdate
from services.place_service import PlaceService


router = APIRouter()


@router.get("/places")
def list_places(service: PlaceService = Depends(get_place_service)):
    return service.list_places()


@router.post("/places", status_code=201)
def save_place(
    data: PlaceCreate,
    response: Response,
    service: PlaceService = Depends(get_place_service),
):
    # A name the account already has returns that place with 200.
    place, created = service.save_place(data.name, data.is_home)
    if not created:
        response.status_code = 200
    return place


@router.patch("/places/{place_id}")
def update_place(
    place_id: int,
    data: PlaceUpdate,
    service: PlaceService = Depends(get_place_service),
):
    place = service.set_home(place_id, data.is_home)
    if place is None:
        raise HTTPException(status_code=404, detail="Place not found")
    return place


@router.delete("/places/{place_id}", status_code=204)
def delete_place(
    place_id: int,
    service: PlaceService = Depends(get_place_service),
):
    if not service.delete_place(place_id):
        raise HTTPException(status_code=404, detail="Place not found")
    return Response(status_code=204)
